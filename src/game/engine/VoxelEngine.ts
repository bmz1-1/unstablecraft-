import * as THREE from 'three';
import { SoundEngine } from '../audio';
import { addItemToPlayer, computeArmorPoints, damageToolDurability, findQuickSwapSlot, transformHeldItem, canHarvestBlock, countItemInPlayer, consumeItemFromPlayer } from '../inventory';
import { BLOCK_BY_ID, BLOCK_BY_KEY, ITEM_BY_KEY } from '../registry';
import { getBoneMealGrowth, getBoneMealSugarCaneHeight, getMatureCropDrops } from '../crops';
import { addCompost } from '../composting';
import { canBreedTogether, canFeedAnimalForBreeding } from '../breeding';
import { getTreeGrowthPlan, TREE_SAPLING_KEYS } from '../trees';
import { canSpawnAquaticWildlife, canSpawnVillageResident, choosePassiveWildlife } from '../wildlife';
import { getFishingBiteDelay, getFishingCatch } from '../fishing';
import { getGrazingOutcome, getShearingYield } from '../grazing';
import type { DimensionId, DimensionSavedState } from '../types';
import { canSleepAtWorldTime, hasNearbyHostile } from '../sleep';
import {
  EntityData,
  EntityKind,
  GameSettings,
  ItemStack,
  PlayerHudSnapshot,
  SavedWorldData,
  SmpEvent,
  SmpSessionConfig,
  WeatherType,
} from '../types';
import {
  FLY_SPEED,
  JUMP_VELOCITY,
  PLAYER_EYE_HEIGHT,
  PLAYER_HALF_W,
  PLAYER_HEIGHT,
  SPRINT_SPEED,
  WALK_SPEED,
  aabbCollidesWorld,
  raycastVoxels,
  stepBodyWithCollisions,
} from '../physics';
import { AtlasData, generateAtlas } from '../textures';
import {
  BIOME_LABELS,
  CHUNK_HEIGHT,
  CHUNK_SIZE,
  SEA_LEVEL,
  chunkIndex,
  generateChunkData,
  getBiomeAt,
  getTerrainHeight,
  hashStringSeed,
  shouldGenerateVillageHamlet,
} from '../worldgen';
import { buildChunkGeometry, getBlockCollisionHeight as getShapeCollisionHeight } from './ChunkMesher';
import { getFluidContactResult } from '../fluids';
import { tickStarvation } from '../survival';
import { calculateRedstoneNetwork, redstonePositionKey } from '../redstone';
import { EntityRig, createEntityRig } from './entities3d';

// Ordinary blocks affected by gravity; intentionally excludes explosive/combat objects.
export const FALLING_BLOCK_KEYS = [
  'sand', 'red_sand', 'gravel',
  'white_concrete_powder', 'orange_concrete_powder', 'magenta_concrete_powder',
  'light_blue_concrete_powder', 'yellow_concrete_powder', 'lime_concrete_powder',
  'pink_concrete_powder', 'gray_concrete_powder', 'light_gray_concrete_powder',
  'cyan_concrete_powder', 'purple_concrete_powder', 'blue_concrete_powder',
  'brown_concrete_powder', 'green_concrete_powder', 'red_concrete_powder',
  'black_concrete_powder', 'anvil', 'chipped_anvil', 'damaged_anvil',
] as const;
const FALLING_BLOCK_IDS = new Set<number>(
  FALLING_BLOCK_KEYS.map((key) => BLOCK_BY_KEY[key]?.id).filter((id): id is number => typeof id === 'number')
);

// Scratch objects outside frame loop (zero GC)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _scale = new THREE.Vector3();
const _color = new THREE.Color();

interface ChunkRecord {
  cx: number;
  cz: number;
  data: Uint16Array;
  opaqueMesh: THREE.Mesh | null;
  cutoutMesh: THREE.Mesh | null;
  waterMesh: THREE.Mesh | null;
  lavaMesh: THREE.Mesh | null;
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  color: THREE.Color;
}

type ProjectileKind = 'arrow' | 'trident' | 'egg' | 'wind_charge' | 'firework';
interface GameProjectile { kind: ProjectileKind; mesh: THREE.Mesh; velocity: THREE.Vector3; age: number; damage: number; returning: boolean; stack?: ItemStack; }
interface PrimedTnt { x: number; y: number; z: number; fuse: number; mesh: THREE.Mesh; vy: number; }
interface DroppedWorldItem { data: { x: number; y: number; z: number; key: string; count: number }; mesh: THREE.Mesh; velocity: THREE.Vector3; age: number; }
interface CrystalObject { x: number; y: number; z: number; mesh: THREE.Group; phase: number; }
interface FishingBobber { x: number; y: number; z: number; elapsed: number; biteAt: number; biteTimer: number; hasBite: boolean; mesh: THREE.Mesh; line: THREE.Line; }

export interface EngineCallbacks {
  onHudUpdate: (snap: PlayerHudSnapshot) => void;
  onInventoryChange: () => void;
  onInteractBlock: (kind: 'crafting_table' | 'furnace' | 'smoker' | 'blast_furnace' | 'campfire' | 'stonecutter' | 'loom' | 'cartography_table' | 'grindstone' | 'chest' | 'anvil' | 'smithing_table', x: number, y: number, z: number) => void;
  onOpenTrade: (entityId: string) => void;
  onPlayerDeath: () => void;
  onChatLog: (msg: string, tone?: 'info' | 'warn' | 'combat') => void;
  onAtlasReady: (tileDataUrls: Record<string, string>) => void;
  onRequestPause: () => void;
}

function detectSoftwareGlFromContext(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class VoxelEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private ambientLight: THREE.AmbientLight;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private blockLights: THREE.PointLight[] = [];
  private blockLightTimer = 0;
  private sound = new SoundEngine();

  private skyColor = new THREE.Color('#78a9ff');
  private skyDayColor = new THREE.Color('#6ca2f8');
  private skyHorizonDayColor = new THREE.Color('#b8daf9');
  private skySunsetColor = new THREE.Color('#e08a58');
  private skyNightColor = new THREE.Color('#0c1222');
  private horizonColor = new THREE.Color('#b8daf9');

  private skyUniforms!: {
    topColor: { value: THREE.Color };
    bottomColor: { value: THREE.Color };
  };
  private skyDome!: THREE.Mesh;
  private sunDisc!: THREE.Mesh;
  private moonDisc!: THREE.Mesh;
  private starsPoints!: THREE.Points;

  private atlas!: AtlasData;
  private atlasTexture!: THREE.CanvasTexture;
  private opaqueMat!: THREE.MeshLambertMaterial;
  private cutoutMat!: THREE.MeshLambertMaterial;
  private waterMat!: THREE.MeshLambertMaterial;
  private lavaMat!: THREE.MeshLambertMaterial;

  private cloudsGroup = new THREE.Group();
  private selectionBox: THREE.LineSegments;
  private handGroup = new THREE.Group();
  private handMesh: THREE.Mesh;
  private handToolGroup = new THREE.Group();
  private particleMesh: THREE.InstancedMesh;
  private particles: Particle[] = [];
  private particleCursor = 0;

  private world: SavedWorldData | null = null;
  private worldSeedNum = 1337;
  private settings: GameSettings;
  private smpEvent: SmpEvent | null = null;
  private smpSession: SmpSessionConfig | null = null;
  private smpMatchTime = 0;

  private chunks = new Map<string, ChunkRecord>();
  private dirtyChunks = new Set<string>();
  private entities = new Map<string, { data: EntityData; rig: EntityRig }>();
  private projectiles: GameProjectile[] = [];
  private primedTnt: PrimedTnt[] = [];
  private droppedItems: DroppedWorldItem[] = [];
  private crystals: CrystalObject[] = [];
  private fireTickTimer = 0;
  private fallingBlockTimer = 0;
  private waterFlowTimer = 0;
  private lavaFlowTimer = 0;
  private redstoneTickAccum = 0;
  private buttonPressTimers = new Map<string, number>();
  private redstonePoweredDevices = new Set<string>();
  private fishingBobber: FishingBobber | null = null;
  private dimensionPortalCooldown = 0;

  private activeMode: 'title' | 'playing' | 'paused' | 'gameover' = 'title';
  private frameId = 0;
  private disposed = false;
  private lastTime = 0;
  private hudEmitAccum = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private titleAngle = 0;
  private hitstopTimer = 0;
  private trauma = 0;
  private damageFlash = 0;
  private stepDist = 0;
  private bobPhase = 0;
  private swingTimer = 0;
  private miningBlock: { x: number; y: number; z: number; progress: number; blockId: number } | null = null;
  private targetHit: ReturnType<typeof raycastVoxels> = null;
  private targetEntityId: string | null = null;

  // Input states
  private keys = new Set<string>();
  private pointerLocked = false;
  private mouseLeft = false;
  private mouseRight = false;
  private dragLooking = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private mobileMove = { x: 0, y: 0 };
  private mobileSprint = false;
  private hungerDrainAccum = 0;
  private starvationDamageAccum = 0;
  private autosaveAccum = 0;
  private weatherDropTimer = 0;
  private sugarCaneGrowthTimer = 0;
  private cropGrowthTimer = 0;
  private saplingGrowthTimer = 0;
  private wildlifeSpawnTimer = 0;
  private heldKeyCached = '';

  private handTexMat!: THREE.MeshLambertMaterial;
  private handSolidMat!: THREE.MeshLambertMaterial;
  private contextLost = false;

  constructor(container: HTMLElement, settings: GameSettings, callbacks: EngineCallbacks) {
    this.container = container;
    this.settings = settings;
    this.callbacks = callbacks;
    this.isSoftwareGl = false;

    this.sound.setVolumes(settings.masterVolume, settings.sfxVolume, settings.musicVolume, settings.muted);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'default',
    });
    this.isSoftwareGl = detectSoftwareGlFromContext(this.renderer.getContext());
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setClearColor(this.horizonColor, 1);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && settings.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.setAttribute('data-testid', 'voxel-canvas');
    container.appendChild(canvas);

    this.scene = new THREE.Scene();
    this.scene.background = this.horizonColor;
    this.scene.fog = new THREE.Fog('#b8daf9', 26, 70);

    // Gradient sky dome (bright azure zenith -> misty pale horizon), square sun/moon, and stars
    this.buildSkySystem();

    // True-color bright daylight rig (crisp meadow greens, warm honey oak, cool sky bounce)
    this.ambientLight = new THREE.AmbientLight('#edf5ff', 0.58);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight('#d6eeff', '#879c78', 0.40);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff8e6', 0.48);
    this.sunLight.position.set(28, 52, 22);
    this.sunLight.castShadow = !this.isSoftwareGl && settings.shadows;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.left = -32;
    this.sunLight.shadow.camera.right = 32;
    this.sunLight.shadow.camera.top = 32;
    this.sunLight.shadow.camera.bottom = -32;
    this.sunLight.shadow.bias = -0.0006;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Small pooled local lights make torches, lanterns and lava illuminate nearby blocks.
    const localLightCount = this.isSoftwareGl ? 3 : 8;
    for (let index = 0; index < localLightCount; index++) {
      const light = new THREE.PointLight('#ffc078', 0, 10, 2);
      light.castShadow = false;
      this.blockLights.push(light);
      this.scene.add(light);
    }

    this.camera = new THREE.PerspectiveCamera(
      settings.fov,
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
      0.1,
      200
    );
    this.scene.add(this.camera);

    // First-person held block/tool viewmodel attached to camera
    const handGeo = new THREE.BoxGeometry(0.28, 0.28, 0.28);
    this.handSolidMat = new THREE.MeshLambertMaterial({ color: '#9c7850' });
    this.handTexMat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
    this.handMesh = new THREE.Mesh(handGeo, this.handSolidMat);
    this.handGroup.position.set(0.46, -0.38, -0.68);
    this.handGroup.add(this.handMesh);
    this.handGroup.add(this.handToolGroup);
    this.camera.add(this.handGroup);

    // Block highlight wireframe
    const boxEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.006, 1.006, 1.006));
    this.selectionBox = new THREE.LineSegments(
      boxEdges,
      new THREE.LineBasicMaterial({ color: 0x0c0f12, transparent: true, opacity: 0.72 })
    );
    this.selectionBox.visible = false;
    this.scene.add(this.selectionBox);

    // Instanced particle ring buffer (block break chips & hit sparks)
    const maxParticles = 140;
    const pGeo = new THREE.BoxGeometry(1, 1, 1);
    const pMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, maxParticles);
    this.particleMesh.frustumCulled = false;
    for (let i = 0; i < maxParticles; i++) {
      this.particles.push({ active: false, x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, size: 0.1, color: new THREE.Color('#fff') });
      _mat4.makeScale(0, 0, 0);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, _color.set('#ffffff'));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.particleMesh);

    this.buildClouds();
    this.rebuildAtlas(settings.resourcePack);
    this.setupTitleBackdrop();
    this.attachEvents();

    this.lastTime = performance.now();
    this.startLoop();
  }

  private buildSkySystem(): void {
    this.skyUniforms = {
      topColor: { value: this.skyDayColor.clone() },
      bottomColor: { value: this.skyHorizonDayColor.clone() },
    };
    const skyGeo = new THREE.SphereGeometry(140, 20, 12);
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = position;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 bottomColor;
        varying vec3 vWorldPos;
        void main() {
          float h = clamp(normalize(vWorldPos).y, 0.0, 1.0);
          float mixFactor = pow(h, 0.65);
          gl_FragColor = vec4(mix(bottomColor, topColor, mixFactor), 1.0);
        }
      `,
    });
    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.skyDome.renderOrder = -10;
    this.scene.add(this.skyDome);

    // Classic crisp square voxel sun with soft warm halo
    const sunGroup = new THREE.Group();
    const sunHalo = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 18),
      new THREE.MeshBasicMaterial({ color: '#fff4c2', transparent: true, opacity: 0.16, side: THREE.DoubleSide, fog: false, depthWrite: false })
    );
    sunHalo.position.z = -0.2;
    const sunCore = new THREE.Mesh(
      new THREE.PlaneGeometry(12, 12),
      new THREE.MeshBasicMaterial({ color: '#fffef0', side: THREE.DoubleSide, fog: false, depthWrite: false })
    );
    sunGroup.add(sunHalo, sunCore);
    this.sunDisc = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.sunDisc.add(sunGroup);
    this.scene.add(this.sunDisc);

    // Square voxel moon
    this.moonDisc = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 10),
      new THREE.MeshBasicMaterial({ color: '#dfe8f7', side: THREE.DoubleSide, fog: false, depthWrite: false })
    );
    this.scene.add(this.moonDisc);

    // Crisp twinkling night stars
    const starPositions = new Float32Array(220 * 3);
    for (let i = 0; i < 220; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.48;
      const r = 128;
      starPositions[i * 3] = Math.cos(theta) * Math.sin(phi) * r;
      starPositions[i * 3 + 1] = Math.cos(phi) * r;
      starPositions[i * 3 + 2] = Math.sin(theta) * Math.sin(phi) * r;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    this.starsPoints = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: '#f2f7ff', size: 1.4, sizeAttenuation: false, transparent: true, opacity: 0.0, fog: false, depthWrite: false })
    );
    this.scene.add(this.starsPoints);
  }

  private buildClouds(): void {
    // Crisp flat 1.21.11-style layered white voxel clouds
    const cloudMat = new THREE.MeshBasicMaterial({ color: '#f8fbff', transparent: true, opacity: 0.86, fog: true });
    const cGeo = new THREE.BoxGeometry(1, 1, 1);
    const patterns: [number, number, number, number][] = [
      [-34, -22, 16, 8], [-12, -30, 22, 10], [18, -20, 14, 12], [-28, 6, 18, 10],
      [6, 4, 24, 9], [32, 12, 15, 8], [-16, 28, 20, 11], [22, 30, 16, 7],
      [-4, -8, 12, 7], [40, -10, 18, 9], [-40, 20, 14, 10], [0, 38, 18, 8],
    ];
    for (const [cx, cz, sx, sz] of patterns) {
      const m = new THREE.Mesh(cGeo, cloudMat);
      m.scale.set(sx, 1.8, sz);
      m.position.set(cx, 54, cz);
      this.cloudsGroup.add(m);
    }
    this.scene.add(this.cloudsGroup);
  }

  public rebuildAtlas(pack: GameSettings['resourcePack']): void {
    this.atlas = generateAtlas(pack);
    if (this.atlasTexture) this.atlasTexture.dispose();

    const tex = new THREE.CanvasTexture(this.atlas.canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 1;
    tex.needsUpdate = true;
    this.atlasTexture = tex;
    this.handTexMat.map = tex;
    this.handTexMat.needsUpdate = true;

    if (!this.opaqueMat) {
      this.opaqueMat = new THREE.MeshLambertMaterial({
        map: tex,
        vertexColors: true,
      });
      this.cutoutMat = new THREE.MeshLambertMaterial({
        map: tex,
        vertexColors: true,
        alphaTest: 0.35,
        side: THREE.DoubleSide,
      });
      this.waterMat = new THREE.MeshLambertMaterial({
        map: tex,
        vertexColors: true,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.lavaMat = new THREE.MeshLambertMaterial({
        map: tex,
        color: '#f4a044',
        emissive: '#c74712',
        emissiveIntensity: 0.48,
        vertexColors: true,
        side: THREE.DoubleSide,
      });
    } else {
      this.opaqueMat.map = tex;
      this.opaqueMat.needsUpdate = true;
      this.cutoutMat.map = tex;
      this.cutoutMat.needsUpdate = true;
      this.waterMat.map = tex;
      this.waterMat.needsUpdate = true;
      this.lavaMat.map = tex;
      this.lavaMat.needsUpdate = true;
    }

    this.callbacks.onAtlasReady(this.atlas.tileDataUrls);
    // Mark all loaded chunks dirty so they pick up the new atlas UVs cleanly
    for (const key of this.chunks.keys()) this.dirtyChunks.add(key);
  }

  public updateSettings(next: GameSettings): void {
    const packChanged = next.resourcePack !== this.settings.resourcePack;
    this.settings = next;
    this.camera.fov = next.fov;
    this.camera.updateProjectionMatrix();
    this.sound.setVolumes(next.masterVolume, next.sfxVolume, next.musicVolume, next.muted);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && next.shadows;
    this.sunLight.castShadow = !this.isSoftwareGl && next.shadows;
    if (packChanged) {
      this.rebuildAtlas(next.resourcePack);
    }
    this.updateFog();
  }

  private updateFog(): void {
    const rd = this.isSoftwareGl ? Math.min(this.settings.renderDistance, 2) : this.settings.renderDistance;
    const far = Math.max(26, rd * CHUNK_SIZE + 8);
    if (this.scene.fog instanceof THREE.Fog) {
      if (this.activeMode === 'title') {
        this.scene.fog.near = 14;
        this.scene.fog.far = 36;
      } else {
        this.scene.fog.near = this.smpEvent?.mapStyle === 'mist_gorge' ? 8 : far * 0.48;
        this.scene.fog.far = this.smpEvent?.mapStyle === 'mist_gorge' ? 28 : far;
      }
    }
  }

  private setupTitleBackdrop(): void {
    this.clearWorld();
    this.worldSeedNum = hashStringSeed('pine_brook_22');
    // Generate cozy 3x3 ring of chunks for live animated launcher backdrop
    const radius = 1;
    for (let cz = -radius; cz <= radius; cz++) {
      for (let cx = -radius; cx <= radius; cx++) {
        this.ensureChunk(cx, cz, false);
      }
    }
    this.rebuildDirtyChunks(16);
    this.spawnInitialWildlife(true);
    this.activeMode = 'title';
    this.skyColor.set('#7aaef8');
    this.horizonColor.set('#c4e1fc');
    this.skyUniforms.topColor.value.copy(this.skyColor);
    this.skyUniforms.bottomColor.value.copy(this.horizonColor);
    this.scene.background = this.horizonColor;
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.copy(this.horizonColor);
    }
    this.skyDome.position.set(7, 24, 6);
    this.starsPoints.position.set(7, 24, 6);
    (this.starsPoints.material as THREE.PointsMaterial).opacity = 0;
    this.sunDisc.position.set(48, 88, -42);
    this.sunDisc.lookAt(7, 24, 6);
    this.moonDisc.position.set(-48, -60, 48);
    this.ambientLight.intensity = 0.58;
    this.hemiLight.intensity = 0.40;
    this.sunLight.intensity = 0.48;
    this.updateFog();
  }

  public loadWorldSession(world: SavedWorldData, smpEvent: SmpEvent | null = null, smpSession: SmpSessionConfig | null = null): void {
    this.clearWorld();
    this.world = world;
    this.world.droppedItems ??= [];
    this.smpEvent = smpEvent;
    this.smpSession = smpSession;
    this.smpMatchTime = 0;
    this.worldSeedNum = hashStringSeed(world.settings.seed);
    this.activeMode = 'playing';
    this.miningBlock = null;
    this.damageFlash = 0;
    this.keys.clear();
    this.mouseLeft = false;
    this.mouseRight = false;

    const rd = this.isSoftwareGl ? 1 : Math.min(2, this.settings.renderDistance);
    const pcx = Math.floor(world.player.x / CHUNK_SIZE);
    const pcz = Math.floor(world.player.z / CHUNK_SIZE);
    for (let cz = pcz - rd; cz <= pcz + rd; cz++) {
      for (let cx = pcx - rd; cx <= pcx + rd; cx++) {
        this.ensureChunk(cx, cz, false);
      }
    }
    this.rebuildDirtyChunks(32);

    // Ensure spawn isn't inside a solid block or floating far above terrain (prevents spawn fall damage)
    const ix = Math.floor(world.player.x);
    const iy = Math.floor(world.player.y);
    const iz = Math.floor(world.player.z);
    const insideSolid = this.isSolidBlock(ix, iy, iz);
    const floatingHigh =
      !world.player.isFlying &&
      Math.abs(world.player.vy) < 0.05 &&
      !this.isSolidBlock(ix, iy - 1, iz) &&
      !this.isSolidBlock(ix, iy - 2, iz);
    if (insideSolid || floatingHigh) {
      world.player.y = this.findSafeSurfaceY(world.player.x, world.player.z) + 0.05;
      world.player.vy = 0;
      world.player.onGround = true;
    }

    for (const item of [...this.world.droppedItems]) this.spawnDroppedItem(item.key, item.count, item.x, item.y, item.z, item);

    if (smpEvent && smpSession) {
      this.spawnSmpEntities(smpEvent, smpSession);
      world.player.yaw = Math.atan2(world.player.x, world.player.z);
      world.player.pitch = -0.04;
      this.callbacks.onChatLog(`Entered ${smpEvent.name} (Local Test Mode). Type /help for commands.`, 'info');
    } else if (Array.isArray(world.entities)) {
      for (const savedEntity of world.entities) this.restoreSavedEntity(savedEntity);
    } else {
      this.spawnInitialWildlife(false);
    }

    this.updateFog();
    this.sound.unlock();
    this.sound.startAmbientMusic();
    this.syncCameraToPlayer(0);
    this.emitHud();
  }

  public setMode(mode: 'title' | 'playing' | 'paused' | 'gameover'): void {
    this.activeMode = mode;
    if (mode !== 'playing') {
      this.keys.clear();
      this.mouseLeft = false;
      this.mouseRight = false;
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
    }
    if (mode === 'title') {
      this.sound.stopAmbientMusic();
      this.setupTitleBackdrop();
    }
  }

  public getWorld(): SavedWorldData | null {
    return this.world;
  }

  public getSmpAiCounts(): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const { data } of this.entities.values()) {
      if (data.kind === 'fighter' && data.faction && data.hp > 0) {
        counts[data.faction] = (counts[data.faction] || 0) + 1;
      }
    }
    return counts;
  }

  public setSmpPaused(paused: boolean): void {
    if (this.smpSession) this.smpSession.paused = paused;
  }

  public setSmpTeam(factionId: string): void {
    if (!this.smpEvent || !this.smpSession || !this.world) return;
    this.smpSession.factionId = factionId;
    this.world.player.faction = factionId;
    this.teleportToSpawn();
  }

  public setWorldTime(time: number): void {
    if (this.world) this.world.settings.worldTime = ((time % 24000) + 24000) % 24000;
  }

  public teleportToSpawn(): void {
    if (!this.world) return;
    if (this.smpEvent && this.smpSession) {
      const f = this.smpEvent.factions.find((x) => x.id === this.smpSession!.factionId) || this.smpEvent.factions[0];
      const [ox, , oz] = f.spawnOffset;
      this.world.player.x = ox + 0.5;
      this.world.player.z = oz + 0.5;
      this.world.player.y = this.findSafeSurfaceY(ox, oz) + 0.2;
      this.world.player.yaw = Math.atan2(this.world.player.x, this.world.player.z);
      this.world.player.pitch = -0.04;
    } else if (this.world.spawnPoint) {
      const spawn = this.world.spawnPoint;
      const groundKey = BLOCK_BY_ID[this.getBlockAt(Math.floor(spawn.x), Math.floor(spawn.y) - 1, Math.floor(spawn.z))]?.key ?? '';
      if (groundKey.endsWith('_bed')) {
        this.world.player.x = spawn.x;
        this.world.player.y = spawn.y;
        this.world.player.z = spawn.z;
        this.world.player.yaw = -0.08;
        this.world.player.pitch = -0.05;
      } else {
        this.world.spawnPoint = undefined;
        this.world.player.x = 8.5;
        this.world.player.z = 13.5;
        this.world.player.y = this.findSafeSurfaceY(8, 13) + 0.2;
        this.world.player.yaw = -0.08;
        this.world.player.pitch = -0.05;
      }
    } else {
      this.world.player.x = 8.5;
      this.world.player.z = 13.5;
      this.world.player.y = this.findSafeSurfaceY(8, 13) + 0.2;
      this.world.player.yaw = -0.08;
      this.world.player.pitch = -0.05;
    }
    this.world.player.vx = 0;
    this.world.player.vy = 0;
    this.world.player.vz = 0;
  }

  public respawnPlayer(): void {
    if (!this.world) return;
    this.world.player.health = this.world.player.maxHealth;
    this.world.player.hunger = this.world.player.maxHunger;
    this.world.player.saturation = 5;
    this.teleportToSpawn();
    this.activeMode = 'playing';
    this.damageFlash = 0;
    this.emitHud();
  }

  public restartSmpMatch(): void {
    if (!this.smpEvent || !this.smpSession || !this.world) return;
    this.clearEntities();
    this.smpMatchTime = 0;
    this.smpSession.paused = false;
    this.respawnPlayer();
    this.spawnSmpEntities(this.smpEvent, this.smpSession);
    this.callbacks.onChatLog('Arena match restarted.', 'info');
  }

  public setMobileInput(mx: number, my: number): void {
    this.mobileMove.x = mx;
    this.mobileMove.y = my;
  }

  public setMobileSprint(active: boolean): void {
    this.mobileSprint = active;
  }

  public triggerMobileJump(): void {
    this.jumpBufferTimer = 0.14;
  }

  public triggerMobileLook(dx: number, dy: number): void {
    if (!this.world || this.activeMode !== 'playing') return;
    const sens = 0.004 * this.settings.sensitivity;
    this.world.player.yaw -= dx * sens;
    this.world.player.pitch = Math.max(-1.48, Math.min(1.48, this.world.player.pitch - dy * sens));
  }

  public triggerMobileBreak(): void {
    if (this.activeMode !== 'playing') return;
    this.swingTimer = 0.25;
    this.handleInstantActionBreak();
  }

  public triggerMobilePlace(): void {
    if (this.activeMode !== 'playing') return;
    this.handleRightClickAction();
  }

  public selectHotbarSlot(index: number): void {
    if (!this.world) return;
    this.world.player.selectedSlot = Math.max(0, Math.min(8, index));
    this.callbacks.onInventoryChange();
    this.emitHud();
  }

  public requestPointerLock(): void {
    if (this.activeMode !== 'playing') return;
    if (this.renderer.domElement.requestPointerLock) {
      try {
        this.renderer.domElement.requestPointerLock();
      } catch {
        // fallback drag-look remains active
      }
    }
  }

  private clearEntities(): void {
    for (const { rig } of this.entities.values()) {
      this.scene.remove(rig.group);
      rig.materials.forEach((m) => m.dispose());
    }
    this.entities.clear();
  }

  private updateDimensionPortals(dt: number): void {
    if (!this.world || this.dimensionPortalCooldown > 0 || this.activeMode !== 'playing') {
      this.dimensionPortalCooldown = Math.max(0, this.dimensionPortalCooldown - Math.max(0, dt));
      return;
    }
    const player = this.world.player;
    const probes = [
      [Math.floor(player.x), Math.floor(player.y), Math.floor(player.z)],
      [Math.floor(player.x), Math.floor(player.y - 0.35), Math.floor(player.z)],
      [Math.floor(player.x), Math.floor(player.y + 1), Math.floor(player.z)],
    ];
    let portalKey = '';
    for (const [x, y, z] of probes) {
      const key = BLOCK_BY_ID[this.getBlockAt(x, y, z)]?.key ?? '';
      if (key === 'nether_portal' || key === 'end_portal') {
        portalKey = key;
        break;
      }
    }
    if (!portalKey) return;
    const current = this.world.settings.dimension ?? 'overworld';
    const destination: DimensionId = portalKey === 'end_portal'
      ? 'end'
      : current === 'nether' ? 'overworld' : 'nether';
    if (destination !== current) this.travelToDimension(destination);
  }

  private travelToDimension(destination: DimensionId): void {
    const world = this.world;
    if (!world || destination === (world.settings.dimension ?? 'overworld')) return;

    const current = world.settings.dimension ?? 'overworld';
    const player = world.player;
    const runtimeEntities = Array.from(this.entities.values()).map(({ data }) => ({ ...data }));
    const dimensionWorld = world as typeof world & {
      droppedItems?: NonNullable<DimensionSavedState['droppedItems']>;
    };
    const currentState: DimensionSavedState = {
      modifications: { ...world.modifications },
      droppedItems: dimensionWorld.droppedItems?.map((item) => ({ ...item })) ?? [],
      chests: Object.fromEntries(Object.entries(world.chests).map(([key, slots]) => [
        key,
        slots.map((item) => item ? { ...item } : null),
      ])),
      furnaces: Object.fromEntries(Object.entries(world.furnaces).map(([key, furnace]) => [
        key,
        {
          ...furnace,
          input: furnace.input ? { ...furnace.input } : null,
          fuel: furnace.fuel ? { ...furnace.fuel } : null,
          output: furnace.output ? { ...furnace.output } : null,
        },
      ])),
      campfires: Object.fromEntries(Object.entries(world.campfires ?? {}).map(([key, campfire]) => [
        key,
        { slots: campfire.slots.map((slot) => ({
          ...slot,
          input: slot.input ? { ...slot.input } : null,
          output: slot.output ? { ...slot.output } : null,
        })) },
      ])),
      entities: runtimeEntities,
      spawnPoint: world.spawnPoint ? { ...world.spawnPoint } : undefined,
      playerPosition: {
        x: player.x, y: player.y, z: player.z, yaw: player.yaw, pitch: player.pitch,
      },
      worldTime: world.settings.worldTime,
      weather: world.settings.weather,
    };
    world.dimensions ??= {};
    world.dimensions[current] = currentState;

    const saved = world.dimensions[destination];
    world.settings.dimension = destination;
    world.modifications = saved ? { ...saved.modifications } : {};
    world.chests = saved
      ? Object.fromEntries(Object.entries(saved.chests).map(([key, slots]) => [
          key, slots.map((item) => item ? { ...item } : null),
        ]))
      : {};
    world.furnaces = saved
      ? Object.fromEntries(Object.entries(saved.furnaces).map(([key, furnace]) => [
          key,
          {
            ...furnace,
            input: furnace.input ? { ...furnace.input } : null,
            fuel: furnace.fuel ? { ...furnace.fuel } : null,
            output: furnace.output ? { ...furnace.output } : null,
          },
        ]))
      : {};
    world.campfires = saved?.campfires
      ? Object.fromEntries(Object.entries(saved.campfires).map(([key, campfire]) => [
          key, { slots: campfire.slots.map((slot) => ({
            ...slot,
            input: slot.input ? { ...slot.input } : null,
            output: slot.output ? { ...slot.output } : null,
          })) },
        ]))
      : {};
    world.entities = saved?.entities?.map((entity) => ({ ...entity })) ?? [];
    dimensionWorld.droppedItems = saved?.droppedItems?.map((item) => ({ ...item })) ?? [];
    world.spawnPoint = saved?.spawnPoint ? { ...saved.spawnPoint } : undefined;
    world.settings.worldTime = saved?.worldTime ?? (destination === 'end' ? 6000 : 1000);
    world.settings.weather = saved?.weather ?? 'clear';

    if (saved) {
      player.x = saved.playerPosition.x;
      player.y = saved.playerPosition.y;
      player.z = saved.playerPosition.z;
      player.yaw = saved.playerPosition.yaw;
      player.pitch = saved.playerPosition.pitch;
    } else if (destination === 'nether') {
      player.x = 5.5;
      player.y = 30;
      player.z = 5.5;
    } else if (destination === 'end') {
      player.x = 5.5;
      player.y = 32;
      player.z = 5.5;
    } else {
      player.x = 8.5;
      player.y = 70;
      player.z = 8.5;
    }
    player.vx = 0;
    player.vy = 0;
    player.vz = 0;
    this.dimensionPortalCooldown = 4;
    this.loadWorldSession(world, this.smpEvent, this.smpSession);
    this.callbacks.onChatLog(`Entered the ${destination} dimension.`, 'info');
  }

  private clearWorld(): void {
    this.removeFishingBobber();
    for (const ch of this.chunks.values()) {
      if (ch.opaqueMesh) {
        this.scene.remove(ch.opaqueMesh);
        ch.opaqueMesh.geometry.dispose();
      }
      if (ch.cutoutMesh) {
        this.scene.remove(ch.cutoutMesh);
        ch.cutoutMesh.geometry.dispose();
      }
      if (ch.waterMesh) {
        this.scene.remove(ch.waterMesh);
        ch.waterMesh.geometry.dispose();
      }
      if (ch.lavaMesh) {
        this.scene.remove(ch.lavaMesh);
        ch.lavaMesh.geometry.dispose();
      }
    }
    this.chunks.clear();
    this.dirtyChunks.clear();
    this.buttonPressTimers.clear();
    this.redstonePoweredDevices.clear();
    this.redstoneTickAccum = 0;
    this.clearEntities();
    for (const q of this.projectiles) { this.scene.remove(q.mesh); (q.mesh.material as THREE.Material).dispose(); q.mesh.geometry.dispose(); }
    this.projectiles = [];
    for (const t of this.primedTnt) { this.scene.remove(t.mesh); (t.mesh.material as THREE.Material).dispose(); t.mesh.geometry.dispose(); }
    this.primedTnt = [];
    for (const item of this.droppedItems) { this.scene.remove(item.mesh); item.mesh.geometry.dispose(); (item.mesh.material as THREE.Material).dispose(); }
    this.droppedItems = [];
    for (const c of this.crystals) { this.scene.remove(c.mesh); c.mesh.traverse(o => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); const m=o.material; if (Array.isArray(m)) m.forEach(v=>v.dispose()); else m.dispose(); } }); }
    this.crystals = [];
    this.fireTickTimer = 0;
  }

  private chunkKey(cx: number, cz: number): string {
    return `${cx},${cz}`;
  }

  private ensureChunk(cx: number, cz: number, markNeighbors = true): ChunkRecord {
    const key = this.chunkKey(cx, cz);
    const existing = this.chunks.get(key);
    if (existing) return existing;

    const data = generateChunkData(cx, cz, {
      seed: this.worldSeedNum,
      caves: this.world?.settings.caves ?? true,
      structures: this.world?.settings.structures ?? true,
      flatWorld: this.world?.settings.flatWorld ?? false,
      dimension: this.world?.settings.dimension ?? 'overworld',
      richOres: this.settings.enabledMods.includes('vein_miner_rule'),
      smpEvent: this.smpEvent,
    });

    // Apply saved block modifications for this chunk
    if (this.world?.modifications) {
      const baseX = cx * CHUNK_SIZE;
      const baseZ = cz * CHUNK_SIZE;
      for (const [k, blockId] of Object.entries(this.world.modifications)) {
        const [sx, sy, sz] = k.split(',').map(Number);
        const lx = sx - baseX;
        const lz = sz - baseZ;
        if (lx >= 0 && lx < CHUNK_SIZE && lz >= 0 && lz < CHUNK_SIZE && sy >= 0 && sy < CHUNK_HEIGHT) {
          data[chunkIndex(lx, sy, lz)] = blockId;
        }
      }
    }

    const rec: ChunkRecord = { cx, cz, data, opaqueMesh: null, cutoutMesh: null, waterMesh: null, lavaMesh: null };
    this.chunks.set(key, rec);
    this.dirtyChunks.add(key);
    if (markNeighbors) {
      this.dirtyChunks.add(this.chunkKey(cx - 1, cz));
      this.dirtyChunks.add(this.chunkKey(cx + 1, cz));
      this.dirtyChunks.add(this.chunkKey(cx, cz - 1));
      this.dirtyChunks.add(this.chunkKey(cx, cz + 1));
    }
    return rec;
  }

  private getBlockAt = (wx: number, wy: number, wz: number): number => {
    if (wy < 0) return 5;
    if (wy >= CHUNK_HEIGHT) return 0;
    const cx = Math.floor(wx / CHUNK_SIZE);
    const cz = Math.floor(wz / CHUNK_SIZE);
    const ch = this.chunks.get(this.chunkKey(cx, cz));
    if (!ch) return 0;
    const lx = ((wx % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const lz = ((wz % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    return ch.data[chunkIndex(lx, Math.floor(wy), lz)];
  };

  private isSolidBlock = (wx: number, wy: number, wz: number): boolean => {
    const id = this.getBlockAt(wx, wy, wz);
    if (id === 0) return false;
    const def = BLOCK_BY_ID[id];
    return !!def?.solid;
  };

  private getBlockCollisionHeight = (wx: number, wy: number, wz: number): number => {
    const id = this.getBlockAt(wx, wy, wz);
    const def = BLOCK_BY_ID[id];
    if (!def?.solid) return 0;
    return getShapeCollisionHeight(def.key);
  };

  private setBlockAt(wx: number, wy: number, wz: number, blockId: number): void {
    if (wy <= 0 || wy >= CHUNK_HEIGHT) return;
    const cx = Math.floor(wx / CHUNK_SIZE);
    const cz = Math.floor(wz / CHUNK_SIZE);
    const ch = this.ensureChunk(cx, cz, false);
    const lx = ((wx % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const lz = ((wz % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    ch.data[chunkIndex(lx, wy, lz)] = blockId;

    // Water hardens adjacent lava into obsidian (source-to-source) or cobblestone.
    const placedDef = BLOCK_BY_ID[blockId];
    const isWater = placedDef?.key === 'water' || !!placedDef?.key.startsWith('water_flow_');
    const isLava = placedDef?.key === 'lava' || !!placedDef?.key.startsWith('lava_flow_');
    if (isWater || isLava) {
      for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        const nx = wx + dx, nz = wz + dz;
        const neighborId = this.getBlockAt(nx, wy, nz);
        const neighborDef = BLOCK_BY_ID[neighborId];
        const neighborWater = neighborDef?.key === 'water' || !!neighborDef?.key.startsWith('water_flow_');
        const neighborLava = neighborDef?.key === 'lava' || !!neighborDef?.key.startsWith('lava_flow_');
        if (!(isWater && neighborLava) && !(isLava && neighborWater)) continue;
        const waterDef = isWater ? placedDef : neighborDef;
        const lavaDef = isLava ? placedDef : neighborDef;
        const lavaX = isLava ? wx : nx;
        const lavaZ = isLava ? wz : nz;
        const resultKey = getFluidContactResult(waterDef?.key === 'water', lavaDef?.key === 'lava');
        this.setBlockAt(lavaX, wy, lavaZ, BLOCK_BY_KEY[resultKey].id);
      }
    }

    if (this.world) {
      this.world.modifications[`${wx},${wy},${wz}`] = blockId;
    }

    this.dirtyChunks.add(this.chunkKey(cx, cz));
    if (lx === 0) this.dirtyChunks.add(this.chunkKey(cx - 1, cz));
    if (lx === CHUNK_SIZE - 1) this.dirtyChunks.add(this.chunkKey(cx + 1, cz));
    if (lz === 0) this.dirtyChunks.add(this.chunkKey(cx, cz - 1));
    if (lz === CHUNK_SIZE - 1) this.dirtyChunks.add(this.chunkKey(cx, cz + 1));
  }

  private rebuildDirtyChunks(budget = 2): void {
    let built = 0;
    for (const key of Array.from(this.dirtyChunks)) {
      if (built >= budget) break;
      this.dirtyChunks.delete(key);
      const ch = this.chunks.get(key);
      if (!ch) continue;
      const geos = buildChunkGeometry(ch.cx, ch.cz, ch.data, this.atlas.uvMap, this.getBlockAt);

      if (ch.opaqueMesh) {
        this.scene.remove(ch.opaqueMesh);
        ch.opaqueMesh.geometry.dispose();
        ch.opaqueMesh = null;
      }
      if (geos.opaque) {
        const m = new THREE.Mesh(geos.opaque, this.opaqueMat);
        m.receiveShadow = true;
        m.castShadow = !this.isSoftwareGl && this.settings.shadows;
        this.scene.add(m);
        ch.opaqueMesh = m;
      }

      if (ch.cutoutMesh) {
        this.scene.remove(ch.cutoutMesh);
        ch.cutoutMesh.geometry.dispose();
        ch.cutoutMesh = null;
      }
      if (geos.cutout) {
        const m = new THREE.Mesh(geos.cutout, this.cutoutMat);
        this.scene.add(m);
        ch.cutoutMesh = m;
      }

      if (ch.waterMesh) {
        this.scene.remove(ch.waterMesh);
        ch.waterMesh.geometry.dispose();
        ch.waterMesh = null;
      }
      if (geos.water) {
        const m = new THREE.Mesh(geos.water, this.waterMat);
        m.renderOrder = 2;
        this.scene.add(m);
        ch.waterMesh = m;
      }

      if (ch.lavaMesh) {
        this.scene.remove(ch.lavaMesh);
        ch.lavaMesh.geometry.dispose();
        ch.lavaMesh = null;
      }
      if (geos.lava) {
        const m = new THREE.Mesh(geos.lava, this.lavaMat);
        m.renderOrder = 1;
        this.scene.add(m);
        ch.lavaMesh = m;
      }

      built++;
    }
  }

  private findSafeSurfaceY(x: number, z: number): number {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    for (let y = CHUNK_HEIGHT - 2; y >= 1; y--) {
      if (this.isSolidBlock(ix, y, iz) && !this.isSolidBlock(ix, y + 1, iz)) {
        return y + 1;
      }
    }
    return getTerrainHeight(ix, iz, this.worldSeedNum, this.world?.settings.flatWorld) + 1;
  }

  private spawnEntity(partial: Omit<EntityData, 'id' | 'vx' | 'vy' | 'vz' | 'yaw' | 'onGround' | 'attackCooldown' | 'windupTimer' | 'hitFlash' | 'koTimer' | 'wanderTimer' | 'wanderYaw' | 'walkPhase'>): EntityData {
    const id = `e_${Date.now()}_${Math.floor(Math.random() * 100000)}`;
    const data: EntityData = {
      ...partial,
      id,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: Math.random() * Math.PI * 2,
      onGround: false,
      attackCooldown: 0,
      windupTimer: 0,
      hitFlash: 0,
      koTimer: 0,
      wanderTimer: Math.random() * 2,
      wanderYaw: Math.random() * Math.PI * 2,
      walkPhase: 0,
    };
    if (data.kind === 'cow' || data.kind === 'sheep') data.grazeTimer ??= 12 + Math.random() * 12;
    if (data.kind === 'sheep') data.woolReady ??= true;
    const rig = createEntityRig(data);
    if (data.isBaby) rig.group.scale.setScalar(0.55);
    if (data.kind === 'chicken' && !data.isBaby) data.eggTimer = 22 + Math.random() * 28;
    rig.group.position.set(data.x, data.y, data.z);
    this.scene.add(rig.group);
    this.entities.set(id, { data, rig });
    this.syncSavedEntities();
    return data;
  }

  private restoreSavedEntity(saved: EntityData): void {
    const data: EntityData = { ...saved };
    if (!data.id || !Number.isFinite(data.x) || !Number.isFinite(data.y) || !Number.isFinite(data.z)) return;
    if (data.kind === 'cow' || data.kind === 'sheep') data.grazeTimer ??= 12 + Math.random() * 12;
    if (data.kind === 'sheep') data.woolReady ??= true;
    const rig = createEntityRig(data);
    if (data.isBaby) rig.group.scale.setScalar(0.55);
    rig.group.position.set(data.x, data.y, data.z);
    this.scene.add(rig.group);
    this.entities.set(data.id, { data, rig });
  }

  private syncSavedEntities(): void {
    if (!this.world || this.smpEvent) return;
    this.world.entities = Array.from(this.entities.values(), ({ data }) => ({ ...data }));
  }

  private spawnInitialWildlife(titleOnly: boolean): void {
    if (!titleOnly) {
      for (const [x, z] of [[4, -8], [9, 4], [-11, 2]] as [number, number][]) {
        this.spawnEntity({ kind: 'chicken', name: 'Chicken', behavior: 'passive', x, y: this.findSafeSurfaceY(x, z), z, hp: 4, maxHp: 4, isAi: true, color: '#eee9d9', accentColor: '#cda34b' });
      }
    }
    // Villager trader right outside starter cabin
    const vy = this.findSafeSurfaceY(7, 10);
    this.spawnEntity({ kind: 'villager', name: 'Frontier Trader', behavior: 'npc', x: 7.5, y: vy, z: 10.5, hp: 20, maxHp: 20, isAi: true, color: '#6b533e', accentColor: '#c99b4a' });

    const passiveList: { kind: EntityKind; name: string; color: string; accent: string; x: number; z: number }[] = [
      { kind: 'sheep', name: 'Meadow Sheep', color: '#e6e3dc', accent: '#c9c1b4', x: -6, z: 9 },
      { kind: 'sheep', name: 'Meadow Sheep', color: '#e0ddd5', accent: '#b8b0a3', x: -9, z: 6 },
      { kind: 'cow', name: 'Valley Cow', color: '#5c4232', accent: '#e3ded7', x: -4, z: -6 },
      { kind: 'pig', name: 'Timber Pig', color: '#d49597', accent: '#c47c80', x: 11, z: -4 },
      { kind: 'hawk', name: 'Ridge Hawk', color: '#6e4e34', accent: '#d9a438', x: 0, z: -4 },
    ];
    for (const p of passiveList) {
      const y = p.kind === 'hawk' ? 35 : this.findSafeSurfaceY(p.x, p.z);
      this.spawnEntity({ kind: p.kind, name: p.name, behavior: p.kind === 'hawk' ? 'flying' : 'passive', x: p.x, y, z: p.z, hp: 10, maxHp: 10, isAi: true, color: p.color, accentColor: p.accent });
    }

    if (!titleOnly && this.world?.settings.difficulty !== 'peaceful') {
      const hy = this.findSafeSurfaceY(-14, -14);
      this.spawnEntity({ kind: 'stalker', name: 'Dusk Stalker', behavior: 'hostile', x: -14, y: hy, z: -14, hp: 18, maxHp: 18, isAi: true, color: '#456b48', accentColor: '#2d4730' });
      const sy = this.findSafeSurfaceY(16, -12);
      this.spawnEntity({ kind: 'sentinel', name: 'Stone Sentinel', behavior: 'neutral', x: 16, y: sy, z: -12, hp: 36, maxHp: 36, isAi: true, color: '#9ea5a8', accentColor: '#697075' });
    }
  }

  private spawnSmpEntities(event: SmpEvent, session: SmpSessionConfig): void {
    const diffHp = { easy: 0.75, normal: 1.0, hard: 1.3, expert: 1.6 }[session.npcDifficulty];
    const perFaction = Math.max(1, Math.floor(session.npcCount / Math.max(1, event.factions.length)));

    event.factions.forEach((faction) => {
      const [ox, , oz] = faction.spawnOffset;
      const chars = event.characters.filter((c) => c.factionId === faction.id && c.id !== session.characterId);

      // Spawn available main characters as clearly marked [AI] fighters
      for (let i = 0; i < Math.min(chars.length, perFaction); i++) {
        const ch = chars[i];
        const sx = ox + (i - 0.5) * 3.2;
        const sz = oz + 1.5;
        this.spawnEntity({
          kind: 'fighter',
          name: ch.name.replace(' (Fan Slot)', ''),
          behavior: 'npc',
          x: sx,
          y: this.findSafeSurfaceY(sx, sz),
          z: sz,
          hp: Math.round(ch.maxHp * diffHp),
          maxHp: Math.round(ch.maxHp * diffHp),
          faction: faction.id,
          isAi: true,
          isMainCharacter: true,
          weapon: faction.id === 'law' || faction.id === 'null' ? 'diamond_sword' : 'iron_sword',
          color: faction.color,
          accentColor: faction.accent,
        });
      }

      // Remaining faction troops
      const extra = Math.max(0, perFaction - chars.length);
      for (let i = 0; i < extra; i++) {
        const angle = (i / Math.max(1, extra)) * Math.PI * 2;
        const sx = ox + Math.cos(angle) * 4.5;
        const sz = oz + Math.sin(angle) * 4.5;
        this.spawnEntity({
          kind: 'fighter',
          name: `${faction.name} #${i + 1}`,
          behavior: 'npc',
          x: sx,
          y: this.findSafeSurfaceY(sx, sz),
          z: sz,
          hp: Math.round(20 * diffHp),
          maxHp: Math.round(20 * diffHp),
          faction: faction.id,
          isAi: true,
          weapon: 'iron_sword',
          color: faction.color,
          accentColor: faction.accent,
        });
      }
    });
  }

  private emitParticles(x: number, y: number, z: number, colorHex: string, count = 8, speed = 3.5): void {
    if (!this.settings.particles) return;
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % this.particles.length;
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 0.5;
      p.y = y + (Math.random() - 0.5) * 0.5;
      p.z = z + (Math.random() - 0.5) * 0.5;
      p.vx = (Math.random() - 0.5) * speed * 1.4;
      p.vy = Math.random() * speed + 1.2;
      p.vz = (Math.random() - 0.5) * speed * 1.4;
      p.life = 0;
      p.maxLife = 0.45 + Math.random() * 0.3;
      p.size = 0.08 + Math.random() * 0.08;
      p.color.set(colorHex);
    }
  }

  private updateParticles(dt: number): void {
    let any = false;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      any = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _mat4.makeScale(0, 0, 0);
        this.particleMesh.setMatrixAt(i, _mat4);
        continue;
      }
      p.vy -= 18 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const s = p.size * (1 - p.life / p.maxLife);
      _v1.set(p.x, p.y, p.z);
      _scale.set(s, s, s);
      _quat.identity();
      _mat4.compose(_v1, _quat, _scale);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, p.color);
    }
    if (any) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  private rebuildToolMesh(kind: 'pickaxe' | 'axe' | 'sword' | 'mace' | 'shovel' | 'torch' | 'bread' | 'generic', colorHex: string): void {
    while (this.handToolGroup.children.length > 0) {
      const child = this.handToolGroup.children[0] as THREE.Mesh;
      child.geometry?.dispose();
      (child.material as THREE.Material)?.dispose?.();
      this.handToolGroup.remove(child);
    }

    const addPart = (w: number, h: number, d: number, x: number, y: number, z: number, col: string) => {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshLambertMaterial({ color: col })
      );
      mesh.position.set(x, y, z);
      this.handToolGroup.add(mesh);
    };

    const wood = '#966b41';
    const woodDark = '#6c4928';
    const headCol = colorHex === '#8a6b48' || colorHex === '#7b5836' ? '#b08350' : colorHex;

    this.handToolGroup.rotation.set(0.08, -0.58, 0.14);
    this.handToolGroup.position.set(-0.04, 0.08, 0.04);

    if (kind === 'pickaxe') {
      addPart(0.042, 0.34, 0.042, 0, -0.02, 0, wood);
      addPart(0.046, 0.05, 0.046, 0, -0.17, 0, woodDark);
      addPart(0.24, 0.055, 0.048, 0, 0.14, 0, headCol);
      addPart(0.06, 0.055, 0.044, -0.14, 0.10, 0, headCol);
      addPart(0.06, 0.055, 0.044, 0.14, 0.10, 0, headCol);
    } else if (kind === 'axe') {
      addPart(0.042, 0.34, 0.042, 0, -0.02, 0, wood);
      addPart(0.14, 0.13, 0.048, -0.07, 0.11, 0, headCol);
      addPart(0.05, 0.18, 0.046, -0.13, 0.09, 0, headCol);
    } else if (kind === 'sword') {
      this.handToolGroup.position.set(-0.06, 0.14, 0.06);
      addPart(0.04, 0.12, 0.04, 0, -0.14, 0, woodDark);
      addPart(0.18, 0.042, 0.05, 0, -0.07, 0, '#c09348');
      addPart(0.068, 0.34, 0.028, 0, 0.12, 0, headCol);
      addPart(0.042, 0.06, 0.024, 0, 0.31, 0, headCol);
    } else if (kind === 'mace') {
      this.handToolGroup.position.set(-0.06, 0.13, 0.06);
      addPart(0.045, 0.34, 0.045, 0, -0.02, 0, woodDark);
      addPart(0.12, 0.10, 0.12, 0, 0.17, 0, headCol);
      addPart(0.17, 0.08, 0.17, 0, 0.25, 0, headCol);
      addPart(0.10, 0.05, 0.10, 0, 0.315, 0, '#d7dadd');
    } else if (kind === 'shovel') {
      addPart(0.04, 0.32, 0.04, 0, -0.04, 0, wood);
      addPart(0.11, 0.13, 0.036, 0, 0.16, 0, headCol);
    } else if (kind === 'torch') {
      addPart(0.048, 0.28, 0.048, 0, -0.02, 0, '#855a34');
      addPart(0.068, 0.055, 0.068, 0, 0.13, 0, '#e87826');
      addPart(0.05, 0.055, 0.05, 0, 0.165, 0, '#ffd65c');
    } else if (kind === 'bread') {
      addPart(0.22, 0.09, 0.14, 0, 0.0, 0, '#cf9444');
      addPart(0.18, 0.035, 0.11, 0, 0.055, 0, '#e5b868');
    } else {
      addPart(0.16, 0.16, 0.16, 0, 0, 0, headCol);
    }
  }

  private updateHandItem(): void {
    if (!this.world) return;
    const stack = this.world.player.hotbar[this.world.player.selectedSlot];
    const key = stack ? stack.key : '__hand__';
    if (key !== this.heldKeyCached) {
      this.heldKeyCached = key;
      const def = stack ? ITEM_BY_KEY[stack.key] : null;
      if (!def) {
        this.handMesh.visible = true;
        this.handToolGroup.visible = false;
        this.handMesh.material = this.handSolidMat;
        this.handSolidMat.color.set('#d8ab86');
        this.handMesh.scale.set(0.45, 0.92, 0.45);
      } else if (def.blockId && def.key !== 'torch' && def.key !== 'lantern') {
        this.handMesh.visible = true;
        this.handToolGroup.visible = false;
        const bDef = BLOCK_BY_ID[def.blockId];
        const uvRect = bDef ? this.atlas.uvMap[bDef.textures.side] || this.atlas.uvMap[bDef.textures.top] : null;
        if (uvRect) {
          const [u0, v0, u1, v1] = uvRect;
          const uvAttr = this.handMesh.geometry.getAttribute('uv') as THREE.BufferAttribute;
          for (let f = 0; f < 6; f++) {
            const base = f * 4;
            uvAttr.setXY(base, u0, v1);
            uvAttr.setXY(base + 1, u1, v1);
            uvAttr.setXY(base + 2, u0, v0);
            uvAttr.setXY(base + 3, u1, v0);
          }
          uvAttr.needsUpdate = true;
          this.handMesh.material = this.handTexMat;
        } else {
          this.handMesh.material = this.handSolidMat;
          this.handSolidMat.color.set(def.color);
        }
        this.handMesh.scale.set(0.92, 0.92, 0.92);
      } else {
        this.handMesh.visible = false;
        this.handToolGroup.visible = true;
        const kind =
          def.key === 'torch' || def.key === 'lantern'
            ? 'torch'
            : def.key === 'bread' || def.category === 'food'
            ? 'bread'
            : def.toolKind === 'pickaxe' || def.toolKind === 'axe' || def.toolKind === 'sword' || def.toolKind === 'mace' || def.toolKind === 'shovel'
            ? def.toolKind
            : 'generic';
        this.rebuildToolMesh(kind, def.color);
      }
    }
  }

  private getHeldItem(): ItemStack | null {
    return this.world ? this.world.player.hotbar[this.world.player.selectedSlot] : null;
  }

  private raycastEntity(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxDist: number): string | null {
    let bestId: string | null = null;
    let bestDist = maxDist;
    for (const { data } of this.entities.values()) {
      if (data.hp <= 0 || data.koTimer > 0) continue;
      const ex = data.x - ox;
      const ey = data.y + 0.9 - oy;
      const ez = data.z - oz;
      const proj = ex * dx + ey * dy + ez * dz;
      if (proj < 0 || proj > bestDist) continue;
      const perpSq = ex * ex + ey * ey + ez * ez - proj * proj;
      if (perpSq < 0.72 * 0.72) {
        bestDist = proj;
        bestId = data.id;
      }
    }
    return bestId;
  }

  private handleInstantActionBreak(): void {
    if (!this.world) return;
    if (this.crystals.length) {
      this.camera.getWorldDirection(_v1);
      for (const crystal of [...this.crystals]) {
        const dx=crystal.x-this.camera.position.x,dy=crystal.y-this.camera.position.y,dz=crystal.z-this.camera.position.z;
        const projection=dx*_v1.x+dy*_v1.y+dz*_v1.z;
        const perp=Math.hypot(dx-_v1.x*projection,dy-_v1.y*projection,dz-_v1.z*projection);
        if(projection>0&&projection<5.5&&perp<0.72){
          this.scene.remove(crystal.mesh);this.crystals=this.crystals.filter(c=>c!==crystal);
          this.explodeAt(crystal.x,crystal.y,crystal.z,6,28,true);return;
        }
      }
    }
    if (this.targetEntityId) {
      this.attackEntity(this.targetEntityId);
      return;
    }
    if (this.targetHit) {
      const { x, y, z, blockId } = this.targetHit;
      const def = BLOCK_BY_ID[blockId];
      if (!def || def.hardness < 0) return;
      this.breakBlock(x, y, z, blockId);
    }
  }

  private attackEntity(id: string): void {
    const entry = this.entities.get(id);
    if (!entry || !this.world || entry.data.hp <= 0) return;
    const { data } = entry;

    // Friendly fire check in UnstableSMP
    if (this.smpSession && data.faction && data.faction === this.smpSession.factionId) {
      return;
    }

    const held = this.getHeldItem();
    const def = held ? ITEM_BY_KEY[held.key] : null;
    const dmg = def?.damage ?? 2;
    data.hp -= dmg;
    data.hitFlash = 0.14;
    this.swingTimer = 0.28;
    this.trauma = Math.min(1, this.trauma + 0.22);
    this.hitstopTimer = 0.035;

    // Knockback away from player
    const kx = data.x - this.world.player.x;
    const kz = data.z - this.world.player.z;
    const kl = Math.max(0.01, Math.hypot(kx, kz));
    data.vx += (kx / kl) * 6.5;
    data.vz += (kz / kl) * 6.5;
    data.vy = 4.2;

    if (data.behavior === 'neutral') data.behavior = 'hostile';

    this.sound.playHit(dmg >= 6);
    this.emitParticles(data.x, data.y + 1.1, data.z, '#d9534f', 10, 4.2);

    if (this.settings.enabledMods.includes('combat_numbers')) {
      this.callbacks.onChatLog(`Hit ${data.name} for ${dmg} dmg (${Math.max(0, Math.round(data.hp))} HP left)`, 'combat');
    }

    // Tool durability
    if (this.world.settings.mode === 'survival' && held && def?.durability) {
      this.world.player.hotbar[this.world.player.selectedSlot] = damageToolDurability(held);
      this.callbacks.onInventoryChange();
    }

    if (data.hp <= 0) {
      data.koTimer = 0.55;
      this.world.player.xp += data.kind === 'fighter' ? 18 : 6;
      if (this.world.player.xp >= 30) {
        this.world.player.xp -= 30;
        this.world.player.level += 1;
        this.sound.playChime();
      }
      // Survival drops are routed through the inventory and use raw food where appropriate.
      if (data.kind === 'cow') {
        addItemToPlayer(this.world.player, { key: 'raw_beef', count: 1 + Math.floor(Math.random() * 3) });
        addItemToPlayer(this.world.player, { key: 'leather', count: 0 + Math.floor(Math.random() * 3) });
      } else if (data.kind === 'pig') addItemToPlayer(this.world.player, { key: 'raw_porkchop', count: 1 + Math.floor(Math.random() * 3) });
      else if (data.kind === 'sheep') addItemToPlayer(this.world.player, { key: 'raw_mutton', count: 1 + Math.floor(Math.random() * 2) });
      else if (data.kind === 'chicken') {
        addItemToPlayer(this.world.player, { key: 'raw_chicken', count: 1 });
        addItemToPlayer(this.world.player, { key: 'feather', count: 1 + Math.floor(Math.random() * 2) });
      } else if (data.kind === 'hawk') addItemToPlayer(this.world.player, { key: 'feather', count: 1 + Math.floor(Math.random() * 2) });
      else if (data.kind === 'carp') addItemToPlayer(this.world.player, { key: 'raw_fish', count: 1 });
      else if (data.kind === 'stalker') {
        addItemToPlayer(this.world.player, { key: 'gunpowder', count: 1 + Math.floor(Math.random() * 2) });
        if (Math.random() < 0.08) addItemToPlayer(this.world.player, { key: 'ender_pearl', count: 1 });
      } else if (data.kind === 'archer') {
        addItemToPlayer(this.world.player, { key: 'arrow', count: 1 + Math.floor(Math.random() * 2) });
        if (Math.random() < 0.5) addItemToPlayer(this.world.player, { key: 'bone', count: 1 });
      } else if (data.kind === 'cinder') {
        addItemToPlayer(this.world.player, { key: 'gunpowder', count: 1 });
        if (Math.random() < 0.35) addItemToPlayer(this.world.player, { key: 'blaze_rod', count: 1 });
        if (Math.random() < 0.12) addItemToPlayer(this.world.player, { key: 'ghast_tear', count: 1 });
      } else if (data.kind === 'fighter') addItemToPlayer(this.world.player, { key: 'emerald', count: 1 });
      else if (data.kind === 'sentinel') addItemToPlayer(this.world.player, { key: 'iron_ingot', count: 1 });
      this.callbacks.onInventoryChange();
    }
  }

  private breakBlock(x: number, y: number, z: number, blockId: number): void {
    const def = BLOCK_BY_ID[blockId];
    if (!def || !this.world) return;
    this.setBlockAt(x, y, z, 0);
    this.sound.playBlockBreak(def.sound);
    this.emitParticles(x + 0.5, y + 0.5, z + 0.5, ITEM_BY_KEY[def.key]?.color || '#8c8c8c', 12, 3.8);
    this.trauma = Math.min(1, this.trauma + 0.08);
    this.miningBlock = null;

    if (this.world.settings.mode === 'survival') {
      const held = this.getHeldItem();
      const dropKey = def.drop || def.key;
      const dropCount = def.dropCount || 1;
      if (canHarvestBlock(def, held) && ITEM_BY_KEY[dropKey]) {
        // Mature crops yield their produce and seed items as separate world drops.
        const matureCropDrops = getMatureCropDrops(def.key);
        if (matureCropDrops.length > 0) {
          matureCropDrops.forEach((drop, index) => {
            this.spawnDroppedItem(drop.key, drop.count, x + 0.35 + index * 0.3, y + 0.55, z + 0.5);
          });
        } else {
          // Survival block drops are collectible world entities, not direct inventory grants.
          this.spawnDroppedItem(dropKey, dropCount, x + 0.5, y + 0.55, z + 0.5);
        }
      }
      const hDef = held ? ITEM_BY_KEY[held.key] : null;
      if (held && hDef?.toolKind && hDef.durability) {
        this.world.player.hotbar[this.world.player.selectedSlot] = damageToolDurability(held);
      }
      this.callbacks.onInventoryChange();
    }
  }

  private spawnProjectile(kind: ProjectileKind, speed: number, damage: number): void {
    if (!this.world) return;
    this.camera.getWorldDirection(_v1);
    const direction = _v1.clone().normalize();
    const geo = kind === 'trident' ? new THREE.CylinderGeometry(0.035, 0.035, 0.95, 5) : kind === 'arrow' ? new THREE.CylinderGeometry(0.025, 0.025, 0.62, 5) : kind === 'firework' ? new THREE.CylinderGeometry(0.075, 0.075, 0.34, 6) : new THREE.SphereGeometry(kind === 'egg' ? 0.11 : 0.14, 6, 5);
    const color = kind === 'trident' ? '#83b7a8' : kind === 'wind_charge' ? '#f4f7f7' : kind === 'egg' ? '#eee6d2' : kind === 'firework' ? '#c75b48' : '#b7a18a';
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color }));
    mesh.position.copy(this.camera.position).addScaledVector(direction, 0.65);
    if (kind === 'trident' || kind === 'arrow') mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
    this.scene.add(mesh);
    this.projectiles.push({ kind, mesh, velocity: direction.multiplyScalar(speed), age: 0, damage, returning: false });
  }

  private explodeAt(x: number, y: number, z: number, radius: number, damage: number, breakBlocks: boolean): void {
    if (!this.world) return;
    this.emitParticles(x, y, z, '#ffb14e', 34, 7);
    this.emitParticles(x, y, z, '#d9d4ca', 20, 5);
    this.sound.playHit(true);
    for (const entry of this.entities.values()) {
      const dx = entry.data.x - x, dy = entry.data.y + 0.8 - y, dz = entry.data.z - z, dist = Math.hypot(dx, dy, dz);
      if (dist > radius || dist < 0.001) continue;
      const force = 1 - dist / radius; entry.data.hp -= damage * force; entry.data.hitFlash = 0.18;
      entry.data.vx += dx / dist * force * 7; entry.data.vy += force * 5; entry.data.vz += dz / dist * force * 7;
      if (entry.data.hp <= 0) entry.data.koTimer = 0.55;
    }
    const p = this.world.player, pd = Math.hypot(p.x - x, p.y + 0.9 - y, p.z - z);
    if (pd < radius && damage > 0) this.damagePlayer(damage * (1 - pd / radius), x, z);
    else if (pd < radius && damage === 0) {
      const dx = p.x - x, dz = p.z - z, len = Math.max(0.1, Math.hypot(dx, dz)), push = (1 - pd / radius) * 8;
      p.vx += dx / len * push; p.vz += dz / len * push; p.vy = Math.max(p.vy, push * 0.65);
    }
    if (breakBlocks) {
      const bx = Math.floor(x), by = Math.floor(y), bz = Math.floor(z);
      for (let ox = -Math.ceil(radius); ox <= Math.ceil(radius); ox++) for (let oy = -Math.ceil(radius); oy <= Math.ceil(radius); oy++) for (let oz = -Math.ceil(radius); oz <= Math.ceil(radius); oz++) {
        if (Math.hypot(ox, oy, oz) > radius) continue;
        const id = this.getBlockAt(bx + ox, by + oy, bz + oz), block = BLOCK_BY_ID[id];
        if (id !== 0 && block && !['bedrock', 'obsidian', 'crying_obsidian'].includes(block.key)) this.setBlockAt(bx + ox, by + oy, bz + oz, 0);
      }
    }
    for (const crystal of [...this.crystals]) if (Math.hypot(crystal.x - x, crystal.y - y, crystal.z - z) <= radius + 1) { this.scene.remove(crystal.mesh); this.crystals = this.crystals.filter(c => c !== crystal); }
  }

  private primeTnt(x: number, y: number, z: number): void {
    if (BLOCK_BY_ID[this.getBlockAt(x, y, z)]?.key !== 'tnt') return;
    this.setBlockAt(x, y, z, 0);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.82, 0.82), new THREE.MeshLambertMaterial({ color: '#e7d5bd', emissive: '#6d2518' }));
    mesh.position.set(x + 0.5, y + 0.5, z + 0.5); this.scene.add(mesh);
    this.primedTnt.push({ x: x + 0.5, y: y + 0.5, z: z + 0.5, fuse: 4, mesh, vy: 0 });
  }

  private spawnDroppedItem(key: string, count: number, x: number, y: number, z: number, savedData?: { x: number; y: number; z: number; key: string; count: number }): void {
    if (!this.world || count <= 0 || !ITEM_BY_KEY[key]) return;
    const data = savedData ?? { x, y, z, key, count };
    const color = ITEM_BY_KEY[key].color || '#d9d1c2';
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.22), new THREE.MeshLambertMaterial({ color }));
    mesh.position.set(x, y, z);
    mesh.rotation.set(Math.random() * 0.4, Math.random() * Math.PI * 2, Math.random() * 0.4);
    this.scene.add(mesh);
    this.droppedItems.push({ data, mesh, velocity: new THREE.Vector3((Math.random() - 0.5) * 1.8, 1.8 + Math.random() * 0.7, (Math.random() - 0.5) * 1.8), age: 0 });
    if (!savedData) {
      this.world.droppedItems ??= [];
      this.world.droppedItems.push(data);
    }
  }

  private removeDroppedItem(index: number): void {
    const item = this.droppedItems[index];
    if (!item) return;
    this.scene.remove(item.mesh);
    item.mesh.geometry.dispose();
    (item.mesh.material as THREE.Material).dispose();
    if (this.world?.droppedItems) {
      const at = this.world.droppedItems.indexOf(item.data);
      if (at >= 0) this.world.droppedItems.splice(at, 1);
    }
    this.droppedItems.splice(index, 1);
  }

  private updateDroppedItems(dt: number): void {
    if (!this.world) return;
    const player = this.world.player;
    for (let i = this.droppedItems.length - 1; i >= 0; i--) {
      const item = this.droppedItems[i];
      item.age += dt;
      item.velocity.y -= 18 * dt;
      item.mesh.position.addScaledVector(item.velocity, dt);
      const x = Math.floor(item.mesh.position.x), z = Math.floor(item.mesh.position.z);
      const belowY = Math.floor(item.mesh.position.y - 0.25);
      if (this.isSolidBlock(x, belowY, z)) {
        item.mesh.position.y = belowY + 1.12;
        item.velocity.y = Math.max(0, -item.velocity.y * 0.22);
        item.velocity.x *= 0.72;
        item.velocity.z *= 0.72;
      }
      if (BLOCK_BY_ID[this.getBlockAt(x, Math.floor(item.mesh.position.y), z)]?.liquid) {
        item.velocity.multiplyScalar(Math.max(0.88, 1 - dt * 1.5));
        item.velocity.y = Math.max(item.velocity.y, 0.15);
      }
      item.mesh.rotation.y += dt * 1.8;
      item.data.x = item.mesh.position.x;
      item.data.y = item.mesh.position.y;
      item.data.z = item.mesh.position.z;
      if (item.age < 0.45 || Math.hypot(player.x - item.data.x, player.y + 0.5 - item.data.y, player.z - item.data.z) > 1.35) continue;
      const remaining = addItemToPlayer(player, { key: item.data.key, count: item.data.count });
      if (remaining < item.data.count) {
        if (remaining <= 0) this.removeDroppedItem(i);
        else item.data.count = remaining;
        this.callbacks.onInventoryChange();
      }
    }
  }

  private updateProjectiles(dt: number): void {
    if (!this.world) return;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const q = this.projectiles[i]; q.age += dt;
      if (q.kind === 'trident' && q.returning) {
        const p = this.world.player, delta = new THREE.Vector3(p.x, p.y + 1, p.z).sub(q.mesh.position);
        if (delta.length() < 0.75) {
          addItemToPlayer(p, q.stack ?? { key: 'trident', count: 1, durability: ITEM_BY_KEY.trident?.durability }); this.callbacks.onInventoryChange();
          this.scene.remove(q.mesh); (q.mesh.material as THREE.Material).dispose(); q.mesh.geometry.dispose(); this.projectiles.splice(i, 1); continue;
        }
        q.velocity.copy(delta.normalize().multiplyScalar(18));
      }
      if (q.age > 8) {
        if (q.kind === 'trident' && !q.returning) { q.returning = true; continue; }
        this.scene.remove(q.mesh); (q.mesh.material as THREE.Material).dispose(); q.mesh.geometry.dispose(); this.projectiles.splice(i, 1); continue;
      }
      if (q.kind !== 'wind_charge') q.velocity.y -= (q.kind === 'arrow' || q.kind === 'trident' ? 9.8 : q.kind === 'firework' ? -0.6 : 3.2) * dt;
      const old = q.mesh.position.clone(); q.mesh.position.addScaledVector(q.velocity, dt);
      const travel = q.mesh.position.distanceTo(old), dir = q.mesh.position.clone().sub(old).normalize();
      const blockHit = travel > 0.001 && !!raycastVoxels(old.x, old.y, old.z, dir.x, dir.y, dir.z, travel + 0.08, this.getBlockAt, id => id !== 0 && !!BLOCK_BY_ID[id] && !BLOCK_BY_ID[id].liquid);
      let target: EntityData | null = null;
      for (const e of this.entities.values()) if (e.data.hp > 0 && e.data.koTimer <= 0 && q.mesh.position.distanceTo(new THREE.Vector3(e.data.x, e.data.y + 0.8, e.data.z)) < 0.58) { target = e.data; break; }
      if (target) {
        const shield = this.getHeldItem();
        const player = this.world.player;
        const fromX = q.mesh.position.x - player.x, fromZ = q.mesh.position.z - player.z;
        const fromLen = Math.max(0.001, Math.hypot(fromX, fromZ));
        const shieldFacing = (fromX * Math.sin(player.yaw) + fromZ * Math.cos(player.yaw)) / fromLen;
        if (q.kind !== 'egg' && this.mouseRight && shield?.key === 'shield' && shieldFacing < -0.35) {
          player.hotbar[player.selectedSlot] = damageToolDurability(shield);
          this.callbacks.onInventoryChange(); this.sound.playChime();
          this.emitParticles(player.x, player.y + 1, player.z, '#b7a17b', 4, 1);
          this.scene.remove(q.mesh); (q.mesh.material as THREE.Material).dispose(); q.mesh.geometry.dispose(); this.projectiles.splice(i, 1); continue;
        }
        if (q.kind === 'egg') {
          if (Math.random() < 0.125) this.spawnEntity({ kind: 'chicken', name: 'Chicken', behavior: 'passive', x: target.x, y: target.y + 0.2, z: target.z, hp: 4, maxHp: 4, isAi: true, color: '#eee9d9', accentColor: '#cda34b' });
        } else if (q.kind === 'arrow' || q.kind === 'trident') {
          target.hp -= q.damage; target.hitFlash = 0.14; target.vx += q.velocity.x * 0.12; target.vy += 1.5; target.vz += q.velocity.z * 0.12;
          if (target.hp <= 0) target.koTimer = 0.55;
        }
      }
      if (blockHit || target) {
        if (q.kind === 'egg' && Math.random() < 0.125) this.spawnEntity({ kind: 'chicken', name: 'Chicken', behavior: 'passive', x: q.mesh.position.x, y: q.mesh.position.y, z: q.mesh.position.z, hp: 4, maxHp: 4, isAi: true, color: '#eee9d9', accentColor: '#cda34b' });
        if (q.kind === 'wind_charge') this.explodeAt(q.mesh.position.x, q.mesh.position.y, q.mesh.position.z, 4, 0, false);
        if (q.kind === 'firework') this.explodeAt(q.mesh.position.x, q.mesh.position.y, q.mesh.position.z, 2.5, 4, false);
        if (q.kind === 'trident' && !q.returning) { q.returning = true; continue; }
        this.scene.remove(q.mesh); (q.mesh.material as THREE.Material).dispose(); q.mesh.geometry.dispose(); this.projectiles.splice(i, 1);
      }
    }
    for (let i = this.primedTnt.length - 1; i >= 0; i--) {
      const t = this.primedTnt[i]; t.fuse -= dt; t.mesh.scale.setScalar(0.82 + Math.sin(performance.now() * 0.025) * 0.08);
      if (t.fuse <= 0) {
        this.scene.remove(t.mesh); (t.mesh.material as THREE.Material).dispose(); t.mesh.geometry.dispose();
        this.explodeAt(t.x, t.y, t.z, 4, 14, true); this.primedTnt.splice(i, 1);
      }
    }
    for (const c of this.crystals) { c.phase += dt; c.mesh.position.y = c.y + Math.sin(c.phase * 2.2) * 0.12; c.mesh.rotation.y += dt * 0.8; }
    this.fireTickTimer += dt;
    if (this.fireTickTimer > 0.7) {
      this.fireTickTimer = 0;
      for (const ch of this.chunks.values()) for (let lz = 0; lz < CHUNK_SIZE; lz++) for (let lx = 0; lx < CHUNK_SIZE; lx++) for (let y = 1; y < CHUNK_HEIGHT - 1; y++) {
        if (ch.data[chunkIndex(lx, y, lz)] !== BLOCK_BY_KEY.fire.id) continue;
        const wx = ch.cx * CHUNK_SIZE + lx, wz = ch.cz * CHUNK_SIZE + lz;
        if (!BLOCK_BY_ID[this.getBlockAt(wx, y - 1, wz)]?.flammable) { if (Math.random() < 0.16) this.setBlockAt(wx, y, wz, 0); continue; }
        for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
          const nx = wx + dx, nz = wz + dz, id = this.getBlockAt(nx, y, nz), nearby = BLOCK_BY_ID[id];
          if (nearby?.key === 'tnt') this.primeTnt(nx, y, nz);
          else if (nearby?.flammable && Math.random() < 0.08) this.setBlockAt(nx, y, nz, BLOCK_BY_KEY.fire.id);
        }
      }
    }
  }

  private handleRightClickAction(): void {
    if (!this.world) return;
    const p = this.world.player;
    const initialHeld = this.getHeldItem();
    if (initialHeld?.key === 'fishing_rod') {
      this.useFishingRod(initialHeld);
      return;
    }

    // 1. Check nearby entity interactions.
    if (this.targetEntityId) {
      const e = this.entities.get(this.targetEntityId);
      if (e?.data.kind === 'villager') {
        this.callbacks.onOpenTrade(e.data.id);
        return;
      }
      const heldForEntity = this.getHeldItem();
      if (e?.data.kind === 'sheep' && heldForEntity?.key === 'shears') {
        const woolCount = getShearingYield(e.data.woolReady !== false, Math.random());
        if (woolCount <= 0) {
          this.callbacks.onChatLog('This sheep needs to graze before its wool grows back.', 'info');
          return;
        }
        e.data.woolReady = false;
        this.spawnDroppedItem('white_wool', woolCount, e.data.x, e.data.y + 0.45, e.data.z);
        if (this.world.settings.mode === 'survival') {
          this.world.player.hotbar[this.world.player.selectedSlot] = damageToolDurability(heldForEntity);
          this.callbacks.onInventoryChange();
        }
        this.sound.playChime();
        this.callbacks.onChatLog(`Sheared ${woolCount} wool.`, 'info');
        return;
      }
      if (e && heldForEntity?.key === 'name_tag') {
        const name = window.prompt('Enter a name for this creature:', e.data.name);
        if (name && name.trim()) {
          e.data.name = name.trim().slice(0, 32);
          this.scene.remove(e.rig.group); e.rig.materials.forEach(m => m.dispose());
          e.rig = createEntityRig(e.data); e.rig.group.position.set(e.data.x, e.data.y, e.data.z); this.scene.add(e.rig.group);
          if (this.world.settings.mode === 'survival') this.consumeHeldOne();
          this.callbacks.onChatLog('Creature renamed.', 'info');
        }
        return;
      }
      if (e && heldForEntity?.key === 'lead' && (e.data.behavior === 'passive' || e.data.behavior === 'neutral')) {
        e.data.tamed = true;
        this.callbacks.onChatLog(`${e.data.name} will now follow you.`, 'info');
        if (this.world.settings.mode === 'survival') this.consumeHeldOne();
        return;
      }
      if (
        e &&
        e.data.behavior === 'passive' &&
        !e.data.isBaby &&
        canFeedAnimalForBreeding(e.data.kind, heldForEntity?.key ?? '') &&
        (e.data.breedCooldown ?? 0) <= 0 &&
        (e.data.loveTimer ?? 0) <= 0
      ) {
        if (this.world.settings.mode === 'survival') this.consumeHeldOne();
        e.data.loveTimer = 10;
        this.emitParticles(e.data.x, e.data.y + 0.9, e.data.z, '#f2a0b4', 7, 1.2);
        this.sound.playChime();

        const partner = Array.from(this.entities.values()).find((other) =>
          other.data.id !== e.data.id &&
          !other.data.isBaby &&
          other.data.behavior === 'passive' &&
          canBreedTogether(e.data.kind, other.data.kind) &&
          (other.data.loveTimer ?? 0) > 0 &&
          (other.data.breedCooldown ?? 0) <= 0 &&
          Math.hypot(other.data.x - e.data.x, other.data.z - e.data.z) <= 3.5
        );
        if (partner) {
          const childX = (e.data.x + partner.data.x) / 2;
          const childZ = (e.data.z + partner.data.z) / 2;
          this.spawnEntity({
            kind: e.data.kind,
            name: `Baby ${e.data.name.replace(/^Baby /, '')}`,
            behavior: 'passive',
            x: childX,
            y: this.findSafeSurfaceY(childX, childZ),
            z: childZ,
            hp: Math.max(4, Math.round((e.data.maxHp + partner.data.maxHp) / 2)),
            maxHp: Math.max(4, Math.round((e.data.maxHp + partner.data.maxHp) / 2)),
            isAi: true,
            color: e.data.color,
            accentColor: e.data.accentColor,
            isBaby: true,
            babyGrowTimer: 300,
          });
          e.data.loveTimer = 0;
          partner.data.loveTimer = 0;
          e.data.breedCooldown = 60;
          partner.data.breedCooldown = 60;
          this.callbacks.onChatLog(`A baby ${e.data.kind} has arrived.`, 'info');
          this.sound.playChime();
        } else {
          this.callbacks.onChatLog(`${e.data.name} is ready to breed. Feed a nearby ${e.data.kind} too.`, 'info');
        }
        return;
      }
    }

    // Toggle doors, trapdoors and fence gates through explicit open block states.
    if (this.targetHit) {
      const bDef = BLOCK_BY_ID[this.targetHit.blockId];
      if (bDef) {
        const isOpen = bDef.key.endsWith('_open');
        const baseKey = isOpen ? bDef.key.slice(0, -5) : bDef.key;
        const openKey = isOpen ? baseKey : `${baseKey}_open`;
        if ((baseKey.endsWith('_door') || baseKey.endsWith('_trapdoor') || baseKey.endsWith('_fence_gate')) && BLOCK_BY_KEY[openKey]) {
          this.setBlockAt(this.targetHit.x, this.targetHit.y, this.targetHit.z, BLOCK_BY_KEY[openKey].id);
          this.sound.playBlockPlace('wood');
          return;
        }
      }
    }

    // Beds set a saved respawn point and skip the night when the area is safe.
    if (this.targetHit) {
      const { x, y, z } = this.targetHit;
      const targetKey = BLOCK_BY_ID[this.getBlockAt(x, y, z)]?.key ?? '';
      if (targetKey.endsWith('_bed')) {
        if (this.smpEvent && this.smpSession) {
          this.callbacks.onChatLog('Beds are disabled during arena events.', 'info');
          return;
        }
        if (!canSleepAtWorldTime(this.world.settings.worldTime)) {
          this.callbacks.onChatLog('You can only sleep at night.', 'info');
          return;
        }
        const hostiles = Array.from(this.entities.values()).map(({ data }) => ({
          x: data.x, y: data.y, z: data.z, behavior: data.behavior, hp: data.hp,
        }));
        if (hasNearbyHostile(p, hostiles, 8)) {
          this.callbacks.onChatLog('You cannot sleep while hostile creatures are nearby.', 'warn');
          return;
        }
        this.world.spawnPoint = { x: x + 0.5, y: y + 1.2, z: z + 0.5 };
        this.world.settings.worldTime = 1000;
        this.world.settings.weather = 'clear';
        this.sound.playChime();
        this.callbacks.onChatLog('You slept through the night. Respawn point set.', 'info');
        return;
      }
    }

    // Switches and buttons power safe building circuits.
    if (this.targetHit) {
      const { x, y, z } = this.targetHit;
      const targetKey = BLOCK_BY_ID[this.targetHit.blockId]?.key ?? '';
      if (targetKey === 'lever' || targetKey === 'lever_on') {
        const nextKey = targetKey === 'lever' ? 'lever_on' : 'lever';
        this.setBlockAt(x, y, z, BLOCK_BY_KEY[nextKey].id);
        this.sound.playBlockPlace('stone');
        this.updateRedstoneNetworks(0, true);
        return;
      }
      if (targetKey.endsWith('_button')) {
        this.buttonPressTimers.set(redstonePositionKey(x, y, z), 1);
        this.sound.playBlockPlace('stone');
        this.updateRedstoneNetworks(0, true);
        return;
      }
    }

    // Composters collect suitable plant and food items into bone meal.
    if (this.targetHit) {
      const { x, y, z } = this.targetHit;
      const targetKey = BLOCK_BY_ID[this.getBlockAt(x, y, z)]?.key ?? '';
      if (targetKey === 'composter' || targetKey === 'composter_ready' || /^composter_level_\\d$/.test(targetKey)) {
        const ready = targetKey === 'composter_ready';
        const level = ready ? 8 : Number(targetKey.match(/\\d$/)?.[0] ?? 0);
        const held = this.getHeldItem();

        if (ready) {
          if (held) {
            this.callbacks.onChatLog('The composter is ready. Switch to an empty hand to collect bone meal.', 'info');
            return;
          }
          this.spawnDroppedItem('bone_meal', 1, x + 0.5, y + 0.55, z + 0.5);
          this.setBlockAt(x, y, z, BLOCK_BY_KEY.composter.id);
          this.sound.playChime();
          this.callbacks.onChatLog('Collected bone meal from the composter.', 'info');
          return;
        }

        if (!held || !addCompost(level, held.key, 0)) {
          this.callbacks.onChatLog('Use a plant or food item to add compost.', 'info');
          return;
        }
        const result = addCompost(level, held.key, Math.random());
        if (!result) return;
        if (this.world.settings.mode === 'survival') this.consumeHeldOne();
        if (result.becameReady) {
          this.setBlockAt(x, y, z, BLOCK_BY_KEY.composter_ready.id);
          this.callbacks.onChatLog('The composter is full. Collect the bone meal with an empty hand.', 'info');
        } else if (result.nextLevel > level) {
          this.setBlockAt(x, y, z, BLOCK_BY_KEY[`composter_level_${result.nextLevel}`].id);
          this.callbacks.onChatLog('Added compost.', 'info');
        } else {
          this.callbacks.onChatLog('The item broke down without raising the compost level.', 'info');
        }
        this.emitParticles(x + 0.5, y + 0.6, z + 0.5, '#748b4b', 5, 0.8);
        this.sound.playBlockPlace('grass');
        return;
      }
    }

    // Bone meal accelerates crops, sugar cane, and planted saplings.
    if (this.targetHit && this.getHeldItem()?.key === 'bone_meal') {
      const { x, y, z } = this.targetHit;
      const cropKey = BLOCK_BY_ID[this.getBlockAt(x, y, z)]?.key ?? '';
      let grew = false;
      let effectColor = '#82b84d';

      const nextCropKey = getBoneMealGrowth(cropKey, Math.random());
      if (nextCropKey && BLOCK_BY_KEY[nextCropKey]) {
        this.setBlockAt(x, y, z, BLOCK_BY_KEY[nextCropKey].id);
        grew = true;
      } else if (cropKey === 'sugar_cane') {
        let baseY = y;
        while (baseY > 1 && BLOCK_BY_ID[this.getBlockAt(x, baseY - 1, z)]?.key === 'sugar_cane') baseY--;
        let topY = y;
        while (topY + 1 < CHUNK_HEIGHT && BLOCK_BY_ID[this.getBlockAt(x, topY + 1, z)]?.key === 'sugar_cane') topY++;
        const height = getBoneMealSugarCaneHeight(topY - baseY + 1);
        if (height && this.getBlockAt(x, topY + 1, z) === 0) {
          this.setBlockAt(x, topY + 1, z, BLOCK_BY_KEY.sugar_cane.id);
          grew = true;
        }
      } else if (TREE_SAPLING_KEYS.includes(cropKey)) {
        const saplingId = this.getBlockAt(x, y, z);
        const plan = getTreeGrowthPlan(cropKey, x, y, z);
        const canGrow = !!plan?.length && plan.every((block) => {
          if (block.y <= 0 || block.y >= CHUNK_HEIGHT) return false;
          const currentId = this.getBlockAt(block.x, block.y, block.z);
          if (block.x === x && block.y === y && block.z === z) return currentId === saplingId;
          if (currentId === 0) return true;
          const current = BLOCK_BY_ID[currentId];
          return block.part === 'leaves' && (!!current?.cutout || !!current?.key.endsWith('_leaves'));
        });
        if (canGrow && plan) {
          for (const block of plan) {
            const id = BLOCK_BY_KEY[block.key]?.id;
            if (id !== undefined) this.setBlockAt(block.x, block.y, block.z, id);
          }
          grew = true;
          effectColor = '#78a85b';
        }
      }

      if (grew) {
        this.emitParticles(x + 0.5, y + 0.8, z + 0.5, effectColor, 9, 1.6);
        this.sound.playBlockPlace(cropKey.endsWith('sapling') || cropKey === 'mangrove_propagule' ? 'wood' : 'grass');
        if (this.world.settings.mode === 'survival') this.consumeHeldOne();
        this.callbacks.onChatLog('The plant grew.', 'info');
        return;
      }
    }

    // 2. Interact with workbench / furnace / chest / anvil
    if (this.targetHit) {
      const bDef = BLOCK_BY_ID[this.targetHit.blockId];
      if (bDef?.interactable && bDef.interactable !== 'bed' && bDef.interactable !== 'lever') {
        this.callbacks.onInteractBlock(bDef.interactable, this.targetHit.x, this.targetHit.y, this.targetHit.z);
        return;
      }
    }

    const held = this.getHeldItem();
    if (!held) return;
    const def = ITEM_BY_KEY[held.key];
    if (!def) return;


    if (held.key === 'flint_and_steel' && this.targetHit) {
      const tx = this.targetHit.x + this.targetHit.nx, ty = this.targetHit.y + this.targetHit.ny, tz = this.targetHit.z + this.targetHit.nz;
      if (BLOCK_BY_ID[this.targetHit.blockId]?.key === 'tnt') this.primeTnt(this.targetHit.x, this.targetHit.y, this.targetHit.z);
      else if (this.getBlockAt(tx, ty, tz) === 0 && ty > 0 && ty < CHUNK_HEIGHT) this.setBlockAt(tx, ty, tz, BLOCK_BY_KEY.fire.id);
      if (this.world.settings.mode === 'survival') p.hotbar[p.selectedSlot] = damageToolDurability(held);
      this.callbacks.onInventoryChange(); return;
    }
    if (held.key === 'end_crystal' && this.targetHit && BLOCK_BY_ID[this.targetHit.blockId]?.key === 'obsidian') {
      const x = this.targetHit.x + 0.5, y = this.targetHit.y + 1, z = this.targetHit.z + 0.5;
      if (this.getBlockAt(this.targetHit.x, this.targetHit.y + 1, this.targetHit.z) === 0 && this.getBlockAt(this.targetHit.x, this.targetHit.y + 2, this.targetHit.z) === 0) {
        const group = new THREE.Group();
        group.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), new THREE.MeshLambertMaterial({ color: '#f2d9f4', transparent: true, opacity: 0.72 })));
        group.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), new THREE.MeshLambertMaterial({ color: '#c56bd0', emissive: '#63266d' })));
        group.position.set(x, y + 0.9, z); this.scene.add(group); this.crystals.push({ x, y: y + 0.9, z, mesh: group, phase: 0 });
        if (this.world.settings.mode === 'survival') this.consumeHeldOne(); return;
      }
    }
    if (held.key === 'bow' || held.key === 'crossbow') {
      const rocket = held.key === 'crossbow' && countItemInPlayer(p, 'firework_rocket') > 0;
      const ammo = countItemInPlayer(p, 'arrow') > 0 ? 'arrow' : countItemInPlayer(p, 'spectral_arrow') > 0 ? 'spectral_arrow' : null;
      if (!rocket && !ammo) { this.callbacks.onChatLog('You need arrows (or a firework rocket for a crossbow).', 'warn'); return; }
      if (this.world.settings.mode === 'survival') consumeItemFromPlayer(p, rocket ? 'firework_rocket' : ammo!, 1);
      this.spawnProjectile(rocket ? 'firework' : 'arrow', held.key === 'crossbow' ? 42 : 34, rocket ? 5 : held.key === 'crossbow' ? 9 : 7);
      if (this.world.settings.mode === 'survival') p.hotbar[p.selectedSlot] = damageToolDurability(held);
      this.callbacks.onInventoryChange(); return;
    }
    if (held.key === 'firework_rocket') { this.spawnProjectile('firework', 24, 4); if (this.world.settings.mode === 'survival') this.consumeHeldOne(); return; }
    if (held.key === 'trident') {
      const thrown = { ...held, count: 1 };
      if (this.world.settings.mode === 'survival') p.hotbar[p.selectedSlot] = held.count > 1 ? { ...held, count: held.count - 1 } : null;
      this.spawnProjectile('trident', 30, 9);
      this.projectiles[this.projectiles.length - 1].stack = thrown;
      this.callbacks.onInventoryChange(); return;
    }
    if (held.key === 'egg') { this.spawnProjectile('egg', 18, 0); if (this.world.settings.mode === 'survival') this.consumeHeldOne(); return; }
    if (held.key === 'wind_charge') { this.spawnProjectile('wind_charge', 18, 0); if (this.world.settings.mode === 'survival') this.consumeHeldOne(); return; }

    // Ender pearls blink the player to the open space on the targeted block face.
    if (held.key === 'ender_pearl' && this.targetHit) {
      const tx = this.targetHit.x + this.targetHit.nx;
      const ty = this.targetHit.y + this.targetHit.ny;
      const tz = this.targetHit.z + this.targetHit.nz;
      if (ty > 1 && ty < CHUNK_HEIGHT - 1 &&
          !this.isSolidBlock(tx, ty, tz) &&
          !this.isSolidBlock(tx, ty + 1, tz) &&
          this.isSolidBlock(tx, ty - 1, tz)) {
        p.x = tx + 0.5;
        p.y = ty;
        p.z = tz + 0.5;
        p.vx = 0; p.vy = 0; p.vz = 0;
        p.onGround = true;
        if (this.world.settings.mode === 'survival') this.consumeHeldOne();
        this.callbacks.onChatLog('Ender pearl used.', 'info');
        return;
      }
    }

    // Buckets collect source fluids and place them into adjacent empty blocks.
    if (this.targetHit && held.key === 'bucket') {
      const targetDef = BLOCK_BY_ID[this.targetHit.blockId];
      if (targetDef?.key === 'water' || targetDef?.key === 'lava') {
        const bucketKey = targetDef.key === 'water' ? 'water_bucket' : 'lava_bucket';
        if (this.world.settings.mode === 'survival' && !transformHeldItem(p, p.selectedSlot, bucketKey)) return;
        this.setBlockAt(this.targetHit.x, this.targetHit.y, this.targetHit.z, 0);
        this.sound.playChime();
        return;
      }
    }
    if (this.targetHit && (held.key === 'water_bucket' || held.key === 'lava_bucket')) {
      const wx = this.targetHit.x + this.targetHit.nx;
      const wy = this.targetHit.y + this.targetHit.ny;
      const wz = this.targetHit.z + this.targetHit.nz;
      if (wy > 0 && wy < CHUNK_HEIGHT && this.getBlockAt(wx, wy, wz) === 0) {
        if (this.world.settings.mode === 'survival' && !transformHeldItem(p, p.selectedSlot, 'bucket')) return;
        const fluidKey = held.key === 'water_bucket' ? 'water' : 'lava';
        this.setBlockAt(wx, wy, wz, BLOCK_BY_KEY[fluidKey].id);
        this.sound.playBlockPlace('water');
        return;
      }
    }

    // Compass and clock display live world information without consuming the item.
    if (held.key === 'compass') {
      const heading = ((Math.round((p.yaw * 180 / Math.PI) / 45) % 8) + 8) % 8;
      const directions = ['South', 'South-West', 'West', 'North-West', 'North', 'North-East', 'East', 'South-East'];
      this.callbacks.onChatLog(`Compass: ${directions[heading]} · X ${Math.floor(p.x)} · Z ${Math.floor(p.z)}`, 'info');
      return;
    }
    if (held.key === 'clock') {
      const time = Math.floor(this.world.settings.worldTime);
      const hour = Math.floor((time / 24000) * 24);
      const minute = Math.floor((((time / 24000) * 24) % 1) * 60);
      this.callbacks.onChatLog(`Clock: ${String(hour).padStart(2,'0')}:${String(minute).padStart(2,'0')}`, 'info');
      return;
    }

    // Wind charges create a short-range gust that launches nearby entities.\n    if (held.key === 'wind_charge') {\n      const originX = this.targetHit ? this.targetHit.x + 0.5 : p.x + Math.sin(p.yaw) * 3;\n      const originY = this.targetHit ? this.targetHit.y + 0.5 : p.y + 1;\n      const originZ = this.targetHit ? this.targetHit.z + 0.5 : p.z + Math.cos(p.yaw) * 3;\n      for (const entry of this.entities.values()) {\n        const dx = entry.data.x - originX;\n        const dy = entry.data.y + 0.8 - originY;\n        const dz = entry.data.z - originZ;\n        const distance = Math.hypot(dx, dy, dz);\n        if (distance > 5 || distance < 0.001) continue;\n        const strength = (1 - distance / 5) * 11;\n        entry.data.vx += (dx / distance) * strength;\n        entry.data.vy += Math.max(2.5, (dy / distance) * strength + 3);\n        entry.data.vz += (dz / distance) * strength;\n      }\n      if (this.world.settings.mode === 'survival') this.consumeHeldOne();\n      this.emitParticles(originX, originY, originZ, '#c8e7ec', 18, 5);\n      this.sound.playChime();\n      this.callbacks.onChatLog('Wind charge released.', 'info');\n      return;\n    }\n\n    // 3. Eat food or drink potion
    if (def.foodPoints && p.hunger < p.maxHunger) {
      p.hunger = Math.min(p.maxHunger, p.hunger + def.foodPoints);
      p.saturation = Math.min(10, p.saturation + (def.saturation ?? 2));
      if (def.potionEffect === 'regen') {
        p.effects.push({ id: 'regen', name: 'Regeneration', remaining: 12 });
      }
      this.sound.playEat();
      this.consumeHeldOne();
      return;
    }
    if (def.potionEffect) {
      if (def.potionEffect === 'healing') {
        p.health = Math.min(p.maxHealth, p.health + 8);
      } else {
        p.effects.push({ id: def.potionEffect, name: def.potionEffect === 'swiftness' ? 'Swiftness' : 'Strength', remaining: 18 });
      }
      this.sound.playChime();
      this.consumeHeldOne();
      return;
    }

    // 4. Spawn egg
    if (def.spawnEntity && this.targetHit) {
      const sx = this.targetHit.x + this.targetHit.nx + 0.5;
      const sy = this.targetHit.y + this.targetHit.ny + 0.1;
      const sz = this.targetHit.z + this.targetHit.nz + 0.5;
      this.spawnEntity({
        kind: def.spawnEntity,
        name: def.name.replace('Spawn ', ''),
        behavior: def.spawnEntity === 'stalker' ? 'hostile' : def.spawnEntity === 'villager' ? 'npc' : def.spawnEntity === 'sentinel' ? 'neutral' : 'passive',
        x: sx,
        y: sy,
        z: sz,
        hp: def.spawnEntity === 'sentinel' ? 36 : 16,
        maxHp: def.spawnEntity === 'sentinel' ? 36 : 16,
        isAi: true,
        color: def.color,
        accentColor: '#3a3a3a',
      });
      this.consumeHeldOne();
      return;
    }

    // 5. Farming: hoes till suitable soil and seeds plant on farmland.
    if (this.targetHit && def.toolKind === 'hoe') {
      const { x, y, z } = this.targetHit;
      const soilId = this.getBlockAt(x, y, z);
      const spaceId = this.getBlockAt(x, y + 1, z);
      const soilKey = BLOCK_BY_ID[soilId]?.key;
      if (spaceId === 0 && ['grass_block', 'dirt', 'coarse_dirt', 'podzol'].includes(soilKey || '')) {
        this.setBlockAt(x, y, z, BLOCK_BY_KEY.farmland.id);
        if (this.world.settings.mode === 'survival') {
          const slot = p.selectedSlot;
          p.hotbar[slot] = damageToolDurability(held);
        }
        this.sound.playBlockPlace('grass');
        this.swingTimer = 0.2;
        this.callbacks.onInventoryChange();
        return;
      }
    }

    if (this.targetHit && held.key === 'wheat_seeds') {
      const { x, y, z } = this.targetHit;
      if (BLOCK_BY_ID[this.getBlockAt(x, y, z)]?.key === 'farmland' && this.getBlockAt(x, y + 1, z) === 0) {
        this.setBlockAt(x, y + 1, z, BLOCK_BY_KEY.wheat_crop.id);
        this.sound.playBlockPlace('foliage');
        this.swingTimer = 0.2;
        if (this.world.settings.mode === 'survival') this.consumeHeldOne();
        return;
      }
    }

    // Root crops and beetroot seeds plant into empty farmland.
    const cropPlanting: Record<string, string> = {
      carrot: 'carrots',
      potato: 'potatoes',
      beetroot_seeds: 'beetroots',
    };
    const cropKey = cropPlanting[held.key];
    if (cropKey && this.targetHit) {
      const { x, y, z } = this.targetHit;
      if (BLOCK_BY_ID[this.getBlockAt(x, y, z)]?.key === 'farmland' && this.getBlockAt(x, y + 1, z) === 0) {
        this.setBlockAt(x, y + 1, z, BLOCK_BY_KEY[cropKey].id);
        this.sound.playBlockPlace('foliage');
        this.swingTimer = 0.2;
        if (this.world.settings.mode === 'survival') this.consumeHeldOne();
        return;
      }
    }

    // Sugar cane can only be planted on suitable ground directly beside water.
    if (held.key === 'sugar_cane' && this.targetHit) {
      const { x, y, z } = this.targetHit;
      const groundId = this.getBlockAt(x, y, z);
      const placeY = y + 1;
      const adjacentWater = [[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dz]) => (this.getBlockAt(x+dx,y,z+dz) === BLOCK_BY_KEY.water.id || this.getBlockAt(x+dx,y+1,z+dz) === BLOCK_BY_KEY.water.id));
      const validGround = ['sand','grass_block','dirt','coarse_dirt','podzol'].includes(BLOCK_BY_ID[groundId]?.key || '');
      if (validGround && adjacentWater && this.getBlockAt(x,placeY,z)===0 && placeY<CHUNK_HEIGHT) {
        this.setBlockAt(x,placeY,z,BLOCK_BY_KEY.sugar_cane.id);
        this.sound.playBlockPlace('foliage');
        if (this.world.settings.mode === 'survival') this.consumeHeldOne();
        return;
      }
    }

    // 6. Place block
    if (def.blockId && this.targetHit) {
      const px = this.targetHit.x + this.targetHit.nx;
      const py = this.targetHit.y + this.targetHit.ny;
      const pz = this.targetHit.z + this.targetHit.nz;
      if (py <= 0 || py >= CHUNK_HEIGHT) return;
      // Don't trap player inside placed solid block
      const bDef = BLOCK_BY_ID[def.blockId];
      if (bDef?.solid) {
        const overlapsPlayer =
          px + 1 > p.x - PLAYER_HALF_W &&
          px < p.x + PLAYER_HALF_W &&
          py + 1 > p.y &&
          py < p.y + PLAYER_HEIGHT &&
          pz + 1 > p.z - PLAYER_HALF_W &&
          pz < p.z + PLAYER_HALF_W;
        if (overlapsPlayer) return;
      }
      this.setBlockAt(px, py, pz, def.blockId);
      this.sound.playBlockPlace(bDef?.sound || 'stone');
      this.swingTimer = 0.2;
      if (this.world.settings.mode === 'survival') {
        this.consumeHeldOne();
      }
    }
  }

  private useFishingRod(held: ItemStack): void {
    if (!this.world) return;
    if (!this.fishingBobber) {
      const target = this.targetHit;
      const targetKey = target ? BLOCK_BY_ID[target.blockId]?.key ?? '' : '';
      if (!target || (targetKey !== 'water' && !targetKey.startsWith('water_flow_'))) {
        this.callbacks.onChatLog('Aim at a water surface to cast your fishing line.', 'info');
        return;
      }

      const x = target.x + 0.5;
      const y = target.y + 0.92;
      const z = target.z + 0.5;
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.12, 8, 6),
        new THREE.MeshLambertMaterial({ color: '#d95b4c' })
      );
      mesh.position.set(x, y, z);
      mesh.castShadow = false;
      mesh.receiveShadow = false;

      const geometry = new THREE.BufferGeometry().setFromPoints([
        this.camera.position.clone(),
        new THREE.Vector3(x, y, z),
      ]);
      const line = new THREE.Line(
        geometry,
        new THREE.LineBasicMaterial({ color: '#ded5be', transparent: true, opacity: 0.82 })
      );
      line.frustumCulled = false;
      this.scene.add(line);
      this.scene.add(mesh);
      this.fishingBobber = {
        x, y, z,
        elapsed: 0,
        biteAt: getFishingBiteDelay(Math.random()),
        biteTimer: 0,
        hasBite: false,
        mesh,
        line,
      };
      this.callbacks.onChatLog('Fishing line cast. Watch for a bite, then reel in.', 'info');
      return;
    }

    const bobber = this.fishingBobber;
    const caught = bobber.hasBite ? getFishingCatch(Math.random()) : null;
    this.removeFishingBobber();

    if (caught) {
      this.spawnDroppedItem(caught.key, caught.count, bobber.x, bobber.y + 0.3, bobber.z);
      const itemName = ITEM_BY_KEY[caught.key]?.name ?? caught.key;
      this.callbacks.onChatLog(`Caught ${caught.count > 1 ? `${caught.count} ` : ''}${itemName}.`, 'info');
      this.sound.playChime();
    } else {
      this.callbacks.onChatLog('No bite this time. Cast again to try another spot.', 'info');
    }

    if (this.world.settings.mode === 'survival') {
      this.world.player.hotbar[this.world.player.selectedSlot] = damageToolDurability(held);
      this.callbacks.onInventoryChange();
    }
  }

  private updateFishing(dt: number): void {
    const bobber = this.fishingBobber;
    if (!bobber || !this.world || this.activeMode !== 'playing') return;

    if (!bobber.hasBite) {
      bobber.elapsed += Math.max(0, dt);
      if (bobber.elapsed >= bobber.biteAt) {
        bobber.hasBite = true;
        bobber.biteTimer = 1.5;
        this.sound.playChime();
        this.emitParticles(bobber.x, bobber.y, bobber.z, '#d9e8f2', 6, 1.1);
        this.callbacks.onChatLog('A fish is biting! Reel in now.', 'info');
      }
    } else {
      bobber.biteTimer -= Math.max(0, dt);
      if (bobber.biteTimer <= 0) {
        bobber.hasBite = false;
        bobber.elapsed = 0;
        bobber.biteAt = getFishingBiteDelay(Math.random());
      }
    }

    const bobY = bobber.y + (bobber.hasBite ? -0.16 : Math.sin(bobber.elapsed * 2.4) * 0.025);
    bobber.mesh.position.set(bobber.x, bobY, bobber.z);
    const linePositions = bobber.line.geometry.getAttribute('position') as THREE.BufferAttribute;
    linePositions.setXYZ(0, this.camera.position.x, this.camera.position.y - 0.18, this.camera.position.z);
    linePositions.setXYZ(1, bobber.x, bobY, bobber.z);
    linePositions.needsUpdate = true;
    bobber.line.geometry.computeBoundingSphere();
  }

  private removeFishingBobber(): void {
    const bobber = this.fishingBobber;
    if (!bobber) return;
    this.scene.remove(bobber.mesh);
    bobber.mesh.geometry.dispose();
    (bobber.mesh.material as THREE.Material).dispose();
    this.scene.remove(bobber.line);
    bobber.line.geometry.dispose();
    (bobber.line.material as THREE.Material).dispose();
    this.fishingBobber = null;
  }

  private consumeHeldOne(): void {
    if (!this.world) return;
    const slot = this.world.player.selectedSlot;
    const held = this.world.player.hotbar[slot];
    if (!held) return;
    if (held.count <= 1) this.world.player.hotbar[slot] = null;
    else this.world.player.hotbar[slot] = { ...held, count: held.count - 1 };
    this.callbacks.onInventoryChange();
  }

  // Local redstone network simulation for lamps and ordinary openable building blocks.
  // Signal propagation intentionally has no destructive or explosive targets.
  private updateRedstoneNetworks(dt: number, force = false): void {
    if (!this.world) return;

    for (const [position, remaining] of this.buttonPressTimers) {
      const next = remaining - Math.max(0, dt);
      if (next <= 0) this.buttonPressTimers.delete(position);
      else this.buttonPressTimers.set(position, next);
    }

    this.redstoneTickAccum += Math.max(0, dt);
    if (!force && this.redstoneTickAccum < 0.35) return;
    this.redstoneTickAccum = 0;

    const p = this.world.player;
    const minX = Math.floor(p.x) - 16;
    const maxX = Math.floor(p.x) + 16;
    const minZ = Math.floor(p.z) - 16;
    const maxZ = Math.floor(p.z) + 16;
    const minY = Math.max(1, Math.floor(p.y) - 16);
    const maxY = Math.min(CHUNK_HEIGHT - 2, Math.floor(p.y) + 16);
    const actors = [
      { x: p.x, y: p.y, z: p.z },
      ...Array.from(this.entities.values())
        .filter(({ data }) => data.hp > 0 && data.koTimer <= 0)
        .map(({ data }) => ({ x: data.x, y: data.y, z: data.z })),
    ];
    const cells: Array<{ x: number; y: number; z: number; key: string; activeSource?: boolean }> = [];

    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          const def = BLOCK_BY_ID[this.getBlockAt(x, y, z)];
          if (!def) continue;
          const key = def.key;
          const position = redstonePositionKey(x, y, z);
          const baseKey = key.endsWith('_open') ? key.slice(0, -5) : key;
          const isOpenable = baseKey.endsWith('_door') ||
            baseKey.endsWith('_trapdoor') ||
            baseKey.endsWith('_fence_gate');
          const isLamp = baseKey === 'redstone_lamp';
          const isWire = key === 'redstone_wire';
          const isButton = key.endsWith('_button');
          const isPlate = key.endsWith('_pressure_plate');
          const isSource = key === 'lever_on' ||
            key === 'redstone_block' ||
            key === 'redstone_torch' ||
            key === 'redstone_wall_torch';
          if (!isOpenable && !isLamp && !isWire && !isButton && !isPlate && !isSource) continue;

          const buttonPressed = isButton && this.buttonPressTimers.has(position);
          const platePressed = isPlate && actors.some((actor) =>
            Math.abs(actor.x - (x + 0.5)) <= 0.48 &&
            Math.abs(actor.z - (z + 0.5)) <= 0.48 &&
            Math.abs(actor.y - (y + 1)) <= 0.2
          );
          cells.push({
            x, y, z, key,
            activeSource: isSource || buttonPressed || platePressed,
          });
        }
      }
    }

    const network = calculateRedstoneNetwork(cells);
    const nextPoweredDevices = new Set(network.poweredDevices);
    for (const cell of cells) {
      const position = redstonePositionKey(cell.x, cell.y, cell.z);
      const wasPowered = this.redstonePoweredDevices.has(position);
      const isPowered = nextPoweredDevices.has(position);
      const baseKey = cell.key.endsWith('_open') ? cell.key.slice(0, -5) : cell.key;
      let nextKey: string | null = null;

      if (baseKey === 'redstone_lamp') {
        nextKey = isPowered ? 'redstone_lamp_on' : 'redstone_lamp';
      } else if (baseKey.endsWith('_door') || baseKey.endsWith('_trapdoor') || baseKey.endsWith('_fence_gate')) {
        if (isPowered) nextKey = `${baseKey}_open`;
        else if (wasPowered) nextKey = baseKey;
      }

      if (nextKey && nextKey !== cell.key) {
        const nextBlock = BLOCK_BY_KEY[nextKey];
        if (nextBlock) this.setBlockAt(cell.x, cell.y, cell.z, nextBlock.id);
      }
    }
    this.redstonePoweredDevices = nextPoweredDevices;
  }

  // Bounded source/flow water simulation. Flow levels are separate block states.
  private updateWaterFlow(dt: number): void {
    if (!this.world) return;
    this.waterFlowTimer += dt;
    if (this.waterFlowTimer < 0.35) return;
    this.waterFlowTimer = 0;
    const sourceId = BLOCK_BY_KEY.water.id;
    const flowIds = Array.from({ length: 7 }, (_, i) => BLOCK_BY_KEY[`water_flow_${i + 1}`].id);
    const levelById = new Map<number, number>(flowIds.map((id, i) => [id, i + 1]));
    const p = this.world.player;
    const minX = Math.floor(p.x) - 12, maxX = Math.floor(p.x) + 12;
    const minZ = Math.floor(p.z) - 12, maxZ = Math.floor(p.z) + 12;
    const minY = Math.max(1, Math.floor(p.y) - 10), maxY = Math.min(CHUNK_HEIGHT - 2, Math.floor(p.y) + 12);
    const snapshot: { x: number; y: number; z: number; id: number; level: number }[] = [];
    for (const chunk of this.chunks.values()) {
      const bx = chunk.cx * CHUNK_SIZE, bz = chunk.cz * CHUNK_SIZE;
      if (bx > maxX || bx + CHUNK_SIZE - 1 < minX || bz > maxZ || bz + CHUNK_SIZE - 1 < minZ) continue;
      for (let y = minY; y <= maxY; y++) for (let z = 0; z < CHUNK_SIZE; z++) for (let x = 0; x < CHUNK_SIZE; x++) {
        const id = chunk.data[chunkIndex(x, y, z)];
        if (id === sourceId || levelById.has(id)) snapshot.push({ x: bx + x, y, z: bz + z, id, level: levelById.get(id) ?? 0 });
      }
    }
    const changes = new Map<string, { x: number; y: number; z: number; id: number }>();
    const queue = (x: number, y: number, z: number, id: number) => {
      if (y <= 0 || y >= CHUNK_HEIGHT) return;
      const key = `${x},${y},${z}`;
      if (!changes.has(key)) changes.set(key, { x, y, z, id });
    };
    for (const cell of snapshot) {
      if (changes.size >= 32) break;
      if (cell.level > 0) {
        const above = this.getBlockAt(cell.x, cell.y + 1, cell.z);
        const supportedAbove = above === sourceId || levelById.has(above);
        const supportedSide = [[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dz]) => {
          const n = this.getBlockAt(cell.x + dx, cell.y, cell.z + dz);
          return n === sourceId || (levelById.get(n) ?? 99) < cell.level;
        });
        if (!supportedAbove && !supportedSide) { queue(cell.x, cell.y, cell.z, 0); continue; }
      }
      const nextLevel = cell.level === 0 ? 1 : cell.level + 1;
      if (nextLevel > 7) continue;
      const nextId = flowIds[nextLevel - 1];
      const below = this.getBlockAt(cell.x, cell.y - 1, cell.z);
      if (below === 0) { queue(cell.x, cell.y - 1, cell.z, nextId); continue; }
      // When the block below is already liquid, continue spreading across this level.
      for (const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        const nx = cell.x + dx, nz = cell.z + dz;
        if (this.getBlockAt(nx, cell.y, nz) === 0) queue(nx, cell.y, nz, nextId);
        if (changes.size >= 32) break;
      }
    }
    for (const change of changes.values()) this.setBlockAt(change.x, change.y, change.z, change.id);
  }

  private updateLavaFlow(dt: number): void {
    if (!this.world) return;
    this.lavaFlowTimer += dt;
    if (this.lavaFlowTimer < 1.25) return;
    this.lavaFlowTimer = 0;
    const sourceId = BLOCK_BY_KEY.lava.id;
    const flowIds = Array.from({ length: 4 }, (_, i) => BLOCK_BY_KEY[`lava_flow_${i + 1}`].id);
    const levelById = new Map<number, number>(flowIds.map((id, i) => [id, i + 1]));
    const p = this.world.player;
    const minX = Math.floor(p.x) - 10, maxX = Math.floor(p.x) + 10;
    const minZ = Math.floor(p.z) - 10, maxZ = Math.floor(p.z) + 10;
    const minY = Math.max(1, Math.floor(p.y) - 8), maxY = Math.min(CHUNK_HEIGHT - 2, Math.floor(p.y) + 10);
    const snapshot: { x: number; y: number; z: number; level: number }[] = [];
    for (const chunk of this.chunks.values()) {
      const bx = chunk.cx * CHUNK_SIZE, bz = chunk.cz * CHUNK_SIZE;
      if (bx > maxX || bx + CHUNK_SIZE - 1 < minX || bz > maxZ || bz + CHUNK_SIZE - 1 < minZ) continue;
      for (let y = minY; y <= maxY; y++) for (let z = 0; z < CHUNK_SIZE; z++) for (let x = 0; x < CHUNK_SIZE; x++) {
        const id = chunk.data[chunkIndex(x, y, z)];
        if (id === sourceId || levelById.has(id)) snapshot.push({ x: bx + x, y, z: bz + z, level: levelById.get(id) ?? 0 });
      }
    }
    const changes = new Map<string, { x: number; y: number; z: number; id: number }>();
    const queue = (x: number, y: number, z: number, id: number) => {
      if (y <= 0 || y >= CHUNK_HEIGHT) return;
      const key = `${x},${y},${z}`;
      if (!changes.has(key)) changes.set(key, { x, y, z, id });
    };
    for (const cell of snapshot) {
      if (changes.size >= 20) break;
      if (cell.level > 0) {
        const above = this.getBlockAt(cell.x, cell.y + 1, cell.z);
        const supportedAbove = above === sourceId || levelById.has(above);
        const supportedSide = [[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dz]) => {
          const n = this.getBlockAt(cell.x + dx, cell.y, cell.z + dz);
          return n === sourceId || (levelById.get(n) ?? 99) < cell.level;
        });
        if (!supportedAbove && !supportedSide) { queue(cell.x, cell.y, cell.z, 0); continue; }
      }
      const nextLevel = cell.level === 0 ? 1 : cell.level + 1;
      if (nextLevel > 4) continue;
      const nextId = flowIds[nextLevel - 1];
      const below = this.getBlockAt(cell.x, cell.y - 1, cell.z);
      if (below === 0) { queue(cell.x, cell.y - 1, cell.z, nextId); continue; }
      for (const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        const nx = cell.x + dx, nz = cell.z + dz;
        if (this.getBlockAt(nx, cell.y, nz) === 0) queue(nx, cell.y, nz, nextId);
        if (changes.size >= 20) break;
      }
    }
    for (const change of changes.values()) this.setBlockAt(change.x, change.y, change.z, change.id);
  }

  // Vanilla-style gravity for ordinary falling terrain/building blocks.
  // The scan is deliberately bounded around the player to keep frame cost predictable.
  private updateFallingBlocks(dt: number): void {
    if (!this.world) return;
    this.fallingBlockTimer += dt;
    if (this.fallingBlockTimer < 0.22) return;
    this.fallingBlockTimer = 0;

    if (FALLING_BLOCK_IDS.size === 0) return;

    const p = this.world.player;
    const centerX = Math.floor(p.x);
    const centerZ = Math.floor(p.z);
    const radius = 12;
    const minX = centerX - radius;
    const maxX = centerX + radius;
    const minZ = centerZ - radius;
    const maxZ = centerZ + radius;
    const minY = Math.max(1, Math.floor(p.y) - 12);
    const maxY = Math.min(CHUNK_HEIGHT - 2, Math.floor(p.y) + 20);
    let moved = 0;

    // Descending scan lets a column settle naturally without moving a block twice.
    for (let y = maxY; y >= minY && moved < 24; y--) {
      for (let z = minZ; z <= maxZ && moved < 24; z++) {
        for (let x = minX; x <= maxX && moved < 24; x++) {
          const id = this.getBlockAt(x, y, z);
          if (!FALLING_BLOCK_IDS.has(id)) continue;
          const belowY = y - 1;
          const belowChunkKey = this.chunkKey(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE));
          if (!this.chunks.has(belowChunkKey) || this.getBlockAt(x, belowY, z) !== 0) continue;

          // Do not let a falling block move into the player's occupied space.
          const overlapsPlayer =
            x + 1 > p.x - PLAYER_HALF_W && x < p.x + PLAYER_HALF_W &&
            belowY + 1 > p.y && belowY < p.y + PLAYER_HEIGHT &&
            z + 1 > p.z - PLAYER_HALF_W && z < p.z + PLAYER_HALF_W;
          if (overlapsPlayer) continue;

          this.setBlockAt(x, y, z, 0);
          this.setBlockAt(x, belowY, z, id);
          moved++;
        }
      }
    }
  }

  private updateCropGrowth(dt: number): void {
    if (!this.world) return;
    this.cropGrowthTimer += dt;
    if (this.cropGrowthTimer < 15) return;
    this.cropGrowthTimer = 0;
    const p = this.world.player;
    const minX = Math.floor(p.x) - 18, maxX = Math.floor(p.x) + 18;
    const minZ = Math.floor(p.z) - 18, maxZ = Math.floor(p.z) + 18;
    const candidates: { x: number; y: number; z: number; nextId: number }[] = [];
    for (const chunk of this.chunks.values()) {
      const bx = chunk.cx * CHUNK_SIZE, bz = chunk.cz * CHUNK_SIZE;
      if (bx > maxX || bx + CHUNK_SIZE - 1 < minX || bz > maxZ || bz + CHUNK_SIZE - 1 < minZ) continue;
      for (let y = 2; y < CHUNK_HEIGHT - 1; y++) for (let lz = 0; lz < CHUNK_SIZE; lz++) for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const def = BLOCK_BY_ID[chunk.data[chunkIndex(lx, y, lz)]];
        if (!def) continue;
        const match = /^(wheat_crop|carrots|potatoes|beetroots)(?:_stage_(\d))?$/.exec(def.key);
        if (!match || BLOCK_BY_ID[chunk.data[chunkIndex(lx, y - 1, lz)]]?.key !== 'farmland') continue;
        const stage = Number(match[2] ?? 0);
        if (stage >= 4) continue;
        const wx = bx + lx, wz = bz + lz;
        let hydrated = false;
        for (let dz = -4; dz <= 4 && !hydrated; dz++) for (let dx = -4; dx <= 4; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) > 4) continue;
          const water = BLOCK_BY_ID[this.getBlockAt(wx + dx, y - 1, wz + dz)];
          if (water?.key === 'water' || water?.key.startsWith('water_flow_')) { hydrated = true; break; }
        }
        if (Math.random() < (hydrated ? 0.28 : 0.035)) {
          const next = BLOCK_BY_KEY[`${match[1]}_stage_${stage + 1}`];
          if (next) candidates.push({ x: wx, y, z: wz, nextId: next.id });
        }
      }
    }
    for (const crop of candidates.slice(0, 10)) this.setBlockAt(crop.x, crop.y, crop.z, crop.nextId);
  }

  private updateNaturalWildlife(dt: number): void {
    if (!this.world || this.smpEvent || this.world.settings.mode === 'spectator') return;
    this.wildlifeSpawnTimer += dt;
    if (this.wildlifeSpawnTimer < 42) return;
    this.wildlifeSpawnTimer = 0;

    const player = this.world.player;
    this.spawnNaturalAquaticWildlife();

    // Settlements receive a small, persistent non-hostile villager population.
    for (const chunk of this.chunks.values()) {
      if (!shouldGenerateVillageHamlet(chunk.cx, chunk.cz, this.worldSeedNum)) continue;
      const barrelId = BLOCK_BY_KEY.barrel.id;
      const composterId = BLOCK_BY_KEY.composter.id;
      const hasVillageStructures =
        chunk.data.filter((id) => id === barrelId).length >= 2 &&
        chunk.data.filter((id) => id === composterId).length >= 2;
      if (!hasVillageStructures) continue;

      const baseX = chunk.cx * CHUNK_SIZE;
      const baseZ = chunk.cz * CHUNK_SIZE;
      const nearbyResidents = Array.from(this.entities.values()).filter(({ data }) =>
        data.kind === 'villager' &&
        data.x >= baseX && data.x < baseX + CHUNK_SIZE &&
        data.z >= baseZ && data.z < baseZ + CHUNK_SIZE &&
        data.hp > 0 && data.koTimer <= 0
      ).length;
      if (!canSpawnVillageResident(hasVillageStructures, nearbyResidents, 2)) continue;

      const residentPositions = [[7.5, 8.5], [8.5, 8.5]] as const;
      for (let index = nearbyResidents; index < 2; index++) {
        const [localX, localZ] = residentPositions[index];
        const x = baseX + localX;
        const z = baseZ + localZ;
        const y = this.findSafeSurfaceY(x, z);
        if (y <= 1 || y >= CHUNK_HEIGHT - 2 || this.getBlockAt(Math.floor(x), y, Math.floor(z)) !== 0) continue;
        const residentNames = ['Village Farmer', 'Village Cartographer'];
        this.spawnEntity({
          kind: 'villager',
          name: residentNames[index],
          behavior: 'npc',
          x, y, z,
          hp: 20,
          maxHp: 20,
          isAi: true,
          color: index === 0 ? '#71834f' : '#527a91',
          accentColor: index === 0 ? '#c3a16c' : '#d1bd8c',
        });
      }
    }

    const animalKinds = new Set<EntityKind>(['cow', 'sheep', 'pig', 'chicken']);
    const population = Array.from(this.entities.values()).filter(({ data }) =>
      animalKinds.has(data.kind) && data.behavior === 'passive'
    ).length;
    if (population >= 20) return;

    const spawnGround = new Set(['grass_block', 'snow_grass', 'podzol', 'mycelium', 'moss_block', 'dirt', 'coarse_dirt', 'rooted_dirt', 'snow_block']);
    for (let attempt = 0; attempt < 8; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const distance = 10 + Math.random() * 13;
      const x = Math.floor(player.x + Math.cos(angle) * distance);
      const z = Math.floor(player.z + Math.sin(angle) * distance);
      const cx = Math.floor(x / CHUNK_SIZE), cz = Math.floor(z / CHUNK_SIZE);
      if (!this.chunks.has(this.chunkKey(cx, cz))) continue;

      const profile = choosePassiveWildlife(getBiomeAt(x, z, this.worldSeedNum));
      if (!profile) continue;
      const y = this.findSafeSurfaceY(x + 0.5, z + 0.5);
      if (y <= 1 || y >= CHUNK_HEIGHT - 2) continue;
      const ground = BLOCK_BY_ID[this.getBlockAt(x, y - 1, z)];
      if (!ground?.solid || ground.liquid || !spawnGround.has(ground.key)) continue;
      if (this.getBlockAt(x, y, z) !== 0 || this.getBlockAt(x, y + 1, z) !== 0) continue;

      const occupied = Array.from(this.entities.values()).some(({ data }) =>
        data.koTimer <= 0 && Math.hypot(data.x - (x + 0.5), data.z - (z + 0.5)) < 5
      );
      if (occupied || Math.hypot(player.x - (x + 0.5), player.z - (z + 0.5)) < 9) continue;

      this.spawnEntity({
        kind: profile.kind,
        name: profile.name,
        behavior: 'passive',
        x: x + 0.5,
        y,
        z: z + 0.5,
        hp: profile.maxHp,
        maxHp: profile.maxHp,
        isAi: true,
        color: profile.color,
        accentColor: profile.accentColor,
      });
      return;
    }
  }

  private spawnNaturalAquaticWildlife(): void {
    if (!this.world) return;
    const fishPopulation = Array.from(this.entities.values()).filter(({ data }) =>
      data.kind === 'carp' && data.behavior === 'aquatic' && data.hp > 0
    ).length;
    if (fishPopulation >= 12) return;

    const player = this.world.player;
    for (let attempt = 0; attempt < 12; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const distance = 9 + Math.random() * 14;
      const x = Math.floor(player.x + Math.cos(angle) * distance);
      const z = Math.floor(player.z + Math.sin(angle) * distance);
      const cx = Math.floor(x / CHUNK_SIZE);
      const cz = Math.floor(z / CHUNK_SIZE);
      if (!this.chunks.has(this.chunkKey(cx, cz))) continue;

      const biome = getBiomeAt(x, z, this.worldSeedNum);
      if (!canSpawnAquaticWildlife(biome)) continue;

      let waterY = -1;
      for (let y = SEA_LEVEL - 3; y >= Math.max(2, SEA_LEVEL - 14); y--) {
        const key = BLOCK_BY_ID[this.getBlockAt(x, y, z)]?.key ?? '';
        const aboveKey = BLOCK_BY_ID[this.getBlockAt(x, y + 1, z)]?.key ?? '';
        const isWater = key === 'water' || key.startsWith('water_flow_');
        const aboveIsWater = aboveKey === 'water' || aboveKey.startsWith('water_flow_');
        if (isWater && aboveIsWater) {
          waterY = y;
          break;
        }
      }
      if (waterY < 0) continue;

      const occupied = Array.from(this.entities.values()).some(({ data }) =>
        data.kind === 'carp' && data.hp > 0 && Math.hypot(data.x - (x + 0.5), data.z - (z + 0.5)) < 3.5
      );
      if (occupied || Math.hypot(player.x - (x + 0.5), player.z - (z + 0.5)) < 8) continue;

      const riverFish = biome === 'river' || biome === 'swamp' || biome === 'mangrove_swamp';
      this.spawnEntity({
        kind: 'carp',
        name: riverFish ? 'River Carp' : 'Wild Carp',
        behavior: 'aquatic',
        x: x + 0.5,
        y: waterY + 0.2,
        z: z + 0.5,
        hp: 4,
        maxHp: 4,
        isAi: true,
        color: '#568ba3',
        accentColor: '#8cb7c9',
      });
      return;
    }
  }

  private updateSaplingGrowth(dt: number): void {
    if (!this.world) return;
    this.saplingGrowthTimer += dt;
    if (this.saplingGrowthTimer < 22) return;
    this.saplingGrowthTimer = 0;

    const player = this.world.player;
    const minX = Math.floor(player.x) - 18, maxX = Math.floor(player.x) + 18;
    const minZ = Math.floor(player.z) - 18, maxZ = Math.floor(player.z) + 18;
    const saplings = new Set(TREE_SAPLING_KEYS);
    const validSoil = new Set(['grass_block', 'dirt', 'coarse_dirt', 'podzol', 'moss_block', 'mud', 'rooted_dirt']);
    const candidates: { x: number; y: number; z: number; key: string; id: number }[] = [];

    for (const chunk of this.chunks.values()) {
      const baseX = chunk.cx * CHUNK_SIZE, baseZ = chunk.cz * CHUNK_SIZE;
      if (baseX > maxX || baseX + CHUNK_SIZE - 1 < minX || baseZ > maxZ || baseZ + CHUNK_SIZE - 1 < minZ) continue;
      const fromX = Math.max(0, minX - baseX), toX = Math.min(CHUNK_SIZE - 1, maxX - baseX);
      const fromZ = Math.max(0, minZ - baseZ), toZ = Math.min(CHUNK_SIZE - 1, maxZ - baseZ);

      for (let y = 1; y < CHUNK_HEIGHT - 10; y++) {
        for (let z = fromZ; z <= toZ; z++) {
          for (let x = fromX; x <= toX; x++) {
            const id = chunk.data[chunkIndex(x, y, z)];
            const def = BLOCK_BY_ID[id];
            if (!def || !saplings.has(def.key)) continue;
            if (!validSoil.has(BLOCK_BY_ID[chunk.data[chunkIndex(x, y - 1, z)]]?.key ?? '')) continue;
            if (this.getBlockAt(baseX + x, y + 1, baseZ + z) !== 0) continue;
            if (Math.random() < 0.12) candidates.push({ x: baseX + x, y, z: baseZ + z, key: def.key, id });
          }
        }
      }
    }
    if (candidates.length === 0) return;

    // Cap simultaneous growth to keep frame-time cost predictable.
    for (const candidate of candidates.slice(0, 2)) {
      const plan = getTreeGrowthPlan(candidate.key, candidate.x, candidate.y, candidate.z);
      if (!plan?.length) continue;
      const canGrow = plan.every((block) => {
        if (block.y <= 0 || block.y >= CHUNK_HEIGHT) return false;
        const currentId = this.getBlockAt(block.x, block.y, block.z);
        if (block.x === candidate.x && block.y === candidate.y && block.z === candidate.z) return currentId === candidate.id;
        if (currentId === 0) return true;
        const current = BLOCK_BY_ID[currentId];
        return block.part === 'leaves' && (!!current?.cutout || !!current?.key.endsWith('_leaves'));
      });
      if (!canGrow) continue;

      for (const block of plan) {
        const id = BLOCK_BY_KEY[block.key]?.id;
        if (id !== undefined) this.setBlockAt(block.x, block.y, block.z, id);
      }
      this.emitParticles(candidate.x + 0.5, candidate.y + 0.8, candidate.z + 0.5, '#78a85b', 10, 1.6);
      this.sound.playBlockPlace('wood');
    }
  }

  private updateSugarCaneGrowth(dt: number): void {
    if (!this.world || this.world.settings.mode === 'creative') return;
    this.sugarCaneGrowthTimer += dt;
    if (this.sugarCaneGrowthTimer < 45) return;
    this.sugarCaneGrowthTimer = 0;
    const caneId = BLOCK_BY_KEY.sugar_cane.id;
    const waterId = BLOCK_BY_KEY.water.id;
    const candidates: { x: number; y: number; z: number }[] = [];
    for (const chunk of this.chunks.values()) {
      for (let lz = 0; lz < CHUNK_SIZE; lz++) {
        for (let lx = 0; lx < CHUNK_SIZE; lx++) {
          for (let y = 1; y < CHUNK_HEIGHT - 1; y++) {
            if (chunk.data[chunkIndex(lx, y, lz)] !== caneId || chunk.data[chunkIndex(lx, y - 1, lz)] === caneId) continue;
            let topY = y;
            while (topY + 1 < CHUNK_HEIGHT && chunk.data[chunkIndex(lx, topY + 1, lz)] === caneId) topY++;
            if (topY - y >= 2) break;
            const wx = chunk.cx * CHUNK_SIZE + lx;
            const wz = chunk.cz * CHUNK_SIZE + lz;
            if (this.getBlockAt(wx, topY + 1, wz) !== 0) break;
            const besideWater = [[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dz]) =>
              this.getBlockAt(wx + dx, y - 1, wz + dz) === waterId ||
              this.getBlockAt(wx + dx, y, wz + dz) === waterId
            );
            if (besideWater) candidates.push({ x: wx, y: topY + 1, z: wz });
            break;
          }
        }
      }
    }
    if (candidates.length === 0) return;
    const selected = candidates[Math.floor(Math.random() * candidates.length)];
    this.setBlockAt(selected.x, selected.y, selected.z, caneId);
    this.sound.playBlockPlace('foliage');
  }

  private updateDayNightAndWeather(dt: number): void {
    if (!this.world) return;
    const isPaused = this.smpSession?.paused;
    if (!isPaused && !this.smpEvent) {
      this.world.settings.worldTime = (this.world.settings.worldTime + dt * 16) % 24000;
    }
    const t = this.world.settings.worldTime / 24000; // 0.25 = noon, 0.75 = midnight
    const sunAngle = (t - 0.25) * Math.PI * 2;
    const sunHeight = Math.cos(sunAngle);
    const dayFactor = Math.max(0, Math.min(1, sunHeight * 0.95 + 0.32));
    const sunsetFactor = Math.max(0, 1 - Math.abs(sunHeight) * 3.8);

    const isRift = this.smpEvent?.mapStyle === 'farlands_rift';
    const isMist = this.smpEvent?.mapStyle === 'mist_gorge';
    this.skyDayColor.set(isRift ? '#2a2240' : isMist ? '#687882' : '#7aaef8');
    this.skyHorizonDayColor.set(isRift ? '#483b64' : isMist ? '#96a6b0' : '#c4e1fc');

    this.skyColor.copy(this.skyNightColor).lerp(this.skyDayColor, dayFactor);
    this.horizonColor.copy(this.skyNightColor).lerp(this.skyHorizonDayColor, dayFactor);
    if (!isRift && !isMist && sunsetFactor > 0.01) {
      this.horizonColor.lerp(this.skySunsetColor, sunsetFactor * 0.65);
    }

    this.skyUniforms.topColor.value.copy(this.skyColor);
    this.skyUniforms.bottomColor.value.copy(this.horizonColor);
    this.scene.background = this.horizonColor;
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.copy(this.horizonColor);
    }

    // Center sky dome, sun, moon, and stars around player
    const px = this.world.player.x;
    const pz = this.world.player.z;
    this.skyDome.position.set(px, 24, pz);
    this.starsPoints.position.set(px, 24, pz);
    (this.starsPoints.material as THREE.PointsMaterial).opacity = Math.max(0, 1 - dayFactor * 1.6);

    const sunOrbit = 98;
    const sunX = px + Math.sin(sunAngle) * sunOrbit;
    const sunY = 24 + Math.cos(sunAngle) * sunOrbit;
    const sunZ = pz - 28;
    this.sunDisc.position.set(sunX, sunY, sunZ);
    this.sunDisc.lookAt(px, 24, pz);
    this.moonDisc.position.set(px - Math.sin(sunAngle) * sunOrbit, 24 - Math.cos(sunAngle) * sunOrbit, pz + 28);
    this.moonDisc.lookAt(px, 24, pz);

    this.ambientLight.intensity = 0.26 + dayFactor * 0.34;
    this.sunLight.intensity = 0.22 + dayFactor * 0.32;
    this.hemiLight.intensity = 0.20 + dayFactor * 0.22;
    this.sunLight.position.set(px + Math.sin(sunAngle) * 34, 20 + sunHeight * 44, pz + 18);
    this.sunLight.target.position.set(px, 22, pz);

    // Drift clouds gently
    this.cloudsGroup.position.x = (this.cloudsGroup.position.x + dt * 0.55) % 48;

    // Rain / snow particles
    const weather: WeatherType = this.world.settings.weather;
    if (weather !== 'clear' && this.settings.particles) {
      this.weatherDropTimer += dt;
      if (this.weatherDropTimer > 0.05) {
        this.weatherDropTimer = 0;
        const p = this.world.player;
        for (let i = 0; i < 3; i++) {
          this.emitParticles(
            p.x + (Math.random() - 0.5) * 18,
            p.y + 9 + Math.random() * 4,
            p.z + (Math.random() - 0.5) * 18,
            weather === 'snow' ? '#e8f0f5' : '#80b0d4',
            1,
            weather === 'snow' ? 0.5 : 1.0
          );
        }
      }
    }
  }

  private updateEntities(dt: number): void {
    if (!this.world || this.smpSession?.paused) return;
    const p = this.world.player;

    for (const [id, entry] of Array.from(this.entities.entries())) {
      const { data, rig } = entry;
      if (data.hitFlash > 0) {
        data.hitFlash = Math.max(0, data.hitFlash - dt);
        rig.materials.forEach((m) => m.emissive.setHex(data.hitFlash > 0 ? 0xffffff : 0x000000));
        rig.materials.forEach((m) => { m.emissiveIntensity = data.hitFlash > 0 ? 0.55 : 0; });
      }

      if (data.koTimer > 0) {
        data.koTimer -= dt;
        rig.group.rotation.z = THREE.MathUtils.damp(rig.group.rotation.z, Math.PI * 0.5, 10, dt);
        if (data.koTimer <= 0) {
          this.scene.remove(rig.group);
          rig.materials.forEach((m) => m.dispose());
          this.entities.delete(id);
        }
        continue;
      }

      data.attackCooldown = Math.max(0, data.attackCooldown - dt);
      if (data.loveTimer !== undefined) data.loveTimer = Math.max(0, data.loveTimer - dt);
      if (data.breedCooldown !== undefined) data.breedCooldown = Math.max(0, data.breedCooldown - dt);
      if (data.isBaby) {
        data.babyGrowTimer = Math.max(0, (data.babyGrowTimer ?? 300) - dt);
        if (data.babyGrowTimer <= 0) {
          data.isBaby = false;
          rig.group.scale.setScalar(1);
        }
      }
      if (data.kind === 'chicken' && !data.isBaby) {
        data.eggTimer = (data.eggTimer ?? 30) - dt;
        if (data.eggTimer <= 0) {
          this.spawnDroppedItem('egg', 1, data.x, data.y + 0.35, data.z);
          data.eggTimer = 28 + Math.random() * 35;
          this.emitParticles(data.x, data.y + 0.2, data.z, '#eee6d2', 4, 1.2);
        }
      }

      if (data.behavior === 'aquatic' || data.kind === 'carp') {
        data.wanderTimer -= dt;
        if (data.wanderTimer <= 0) {
          data.wanderTimer = 2.2 + Math.random() * 3.2;
          data.wanderYaw += (Math.random() - 0.5) * Math.PI * 1.6;
        }
        const swimSpeed = 0.75 + Math.sin(data.walkPhase * 0.7) * 0.18;
        const nextX = data.x + Math.sin(data.wanderYaw) * swimSpeed * dt;
        const nextZ = data.z + Math.cos(data.wanderYaw) * swimSpeed * dt;
        const waterKey = BLOCK_BY_ID[this.getBlockAt(Math.floor(nextX), Math.floor(data.y + 0.35), Math.floor(nextZ))]?.key ?? '';
        if (waterKey === 'water' || waterKey.startsWith('water_flow_')) {
          data.x = nextX;
          data.z = nextZ;
          data.vx = Math.sin(data.wanderYaw) * swimSpeed;
          data.vz = Math.cos(data.wanderYaw) * swimSpeed;
        } else {
          data.wanderYaw += Math.PI * (0.65 + Math.random() * 0.7);
          data.vx = 0;
          data.vz = 0;
        }
        data.yaw = data.wanderYaw;
        data.onGround = false;
        data.walkPhase += dt * 4.2;
        data.y += Math.sin(performance.now() * 0.0018 + data.walkPhase) * 0.006;
        rig.group.position.set(data.x, data.y, data.z);
        rig.group.rotation.y = data.yaw;
        continue;
      }

      if (data.kind === 'cow' || data.kind === 'sheep') {
        data.grazeTimer = Math.max(0, (data.grazeTimer ?? 12) - dt);
        if (data.grazeTimer <= 0) {
          const gx = Math.floor(data.x);
          const gy = Math.floor(data.y) - 1;
          const gz = Math.floor(data.z);
          const groundKey = BLOCK_BY_ID[this.getBlockAt(gx, gy, gz)]?.key ?? '';
          const outcome = getGrazingOutcome(data.kind, groundKey, data.woolReady !== false);
          if (outcome) {
            this.setBlockAt(gx, gy, gz, BLOCK_BY_KEY[outcome.blockKey].id);
            data.woolReady = outcome.woolReady;
            data.grazeTimer = 18 + Math.random() * 14;
            this.emitParticles(data.x, data.y + 0.15, data.z, '#78a84d', 3, 0.7);
          } else {
            data.grazeTimer = 3 + Math.random() * 4;
          }
        }
      }

      if (data.kind === 'hawk') {
        data.yaw += dt * 0.35;
        data.x += Math.sin(data.yaw) * 3.2 * dt;
        data.z += Math.cos(data.yaw) * 3.2 * dt;
        data.y = 35 + Math.sin(performance.now() * 0.001 + data.walkPhase) * 1.5;
        data.walkPhase += dt * 6;
        if (rig.wingL && rig.wingR) {
          rig.wingL.rotation.z = Math.sin(data.walkPhase) * 0.45;
          rig.wingR.rotation.z = -Math.sin(data.walkPhase) * 0.45;
        }
        rig.group.position.set(data.x, data.y, data.z);
        rig.group.rotation.y = data.yaw;
        continue;
      }

      let targetX = data.x;
      let targetZ = data.z;
      let wantsChase = false;
      let moveSpeed = 1.6;
      let targetEntityEntry: { data: EntityData } | null = null;

      if (data.tamed) {
        const followDistance = Math.hypot(p.x - data.x, p.z - data.z);
        if (followDistance > 3.2) {
          targetX = p.x;
          targetZ = p.z;
          wantsChase = true;
          moveSpeed = 2.0;
        } else {
          data.vx *= 0.65;
          data.vz *= 0.65;
        }
      }

      if (!data.tamed && data.kind === 'fighter' && data.faction) {
        // UnstableSMP faction AI: locate nearest living enemy fighter or opposing player
        let bestDist = 36;
        for (const other of this.entities.values()) {
          if (other.data.id === id || other.data.hp <= 0 || other.data.koTimer > 0) continue;
          if (other.data.kind !== 'fighter' || other.data.faction === data.faction) continue;
          const d = Math.hypot(other.data.x - data.x, other.data.z - data.z);
          if (d < bestDist) {
            bestDist = d;
            targetX = other.data.x;
            targetZ = other.data.z;
            targetEntityEntry = other;
            wantsChase = true;
          }
        }
        // Consider player if opposing faction and not spectator/creative
        if (this.world.settings.mode === 'survival' && this.smpSession && !this.smpSession.spectator && data.faction !== this.smpSession.factionId) {
          const dp = Math.hypot(p.x - data.x, p.z - data.z);
          if (dp < bestDist) {
            bestDist = dp;
            targetX = p.x;
            targetZ = p.z;
            targetEntityEntry = null;
            wantsChase = true;
          }
        }
        moveSpeed = { easy: 2.2, normal: 2.9, hard: 3.5, expert: 4.1 }[this.smpSession?.npcDifficulty || 'normal'];
      } else if (!data.tamed && data.behavior === 'hostile' && this.world.settings.mode === 'survival') {
        const dp = Math.hypot(p.x - data.x, p.z - data.z);
        if (dp < 16) {
          targetX = p.x;
          targetZ = p.z;
          wantsChase = true;
          moveSpeed = 2.6;
        }
      }

      if (wantsChase) {
        const dx = targetX - data.x;
        const dz = targetZ - data.z;
        const dist = Math.hypot(dx, dz);
        data.yaw = Math.atan2(dx, dz);
        if (dist > 1.75) {
          data.vx = (dx / dist) * moveSpeed;
          data.vz = (dz / dist) * moveSpeed;
          if (data.onGround && this.isSolidBlock(Math.floor(data.x + (dx / dist) * 0.8), Math.floor(data.y), Math.floor(data.z + (dz / dist) * 0.8))) {
            data.vy = 8.4; // hop over obstacle blocks
          }
        } else {
          data.vx *= 0.7;
          data.vz *= 0.7;
          if (data.attackCooldown <= 0) {
            data.attackCooldown = 1.05;
            data.windupTimer = 0.25;
            if (targetEntityEntry) {
              const eDmg = data.isMainCharacter ? 4 : 2.5;
              targetEntityEntry.data.hp -= eDmg;
              targetEntityEntry.data.hitFlash = 0.14;
              if (targetEntityEntry.data.hp <= 0) {
                targetEntityEntry.data.koTimer = 0.55;
                if (this.settings.enabledMods.includes('combat_numbers')) {
                  this.callbacks.onChatLog(`[AI] ${data.name} defeated [AI] ${targetEntityEntry.data.name}`, 'combat');
                }
              }
            } else if (this.world.settings.mode === 'survival' && !this.smpSession?.spectator) {
              this.damagePlayer(data.isMainCharacter ? 3 : 2, data.x, data.z);
            }
          }
        }
      } else if (data.tamed) {
        // Stay close to the player once within lead-follow range.
        data.vx *= 0.65;
        data.vz *= 0.65;
      } else {
        // Gentle wandering
        data.wanderTimer -= dt;
        if (data.wanderTimer <= 0) {
          data.wanderTimer = 1.8 + Math.random() * 2.8;
          data.wanderYaw = Math.random() * Math.PI * 2;
        }
        const idle = data.kind === 'villager' ? 0.0 : 0.75;
        data.vx = Math.sin(data.wanderYaw) * idle;
        data.vz = Math.cos(data.wanderYaw) * idle;
        data.yaw = data.wanderYaw;
      }

      stepBodyWithCollisions(data, dt, this.isSolidBlock, true, 0.3, 1.6, this.getBlockCollisionHeight);
      const speed = Math.hypot(data.vx, data.vz);
      data.walkPhase += speed * dt * 2.5;

      rig.group.position.set(data.x, data.y, data.z);
      rig.group.rotation.y = data.yaw;

      const swing = Math.sin(data.walkPhase) * Math.min(1, speed * 0.4) * 0.55;
      if (rig.legFL) rig.legFL.rotation.x = swing;
      if (rig.legFR) rig.legFR.rotation.x = -swing;
      if (rig.legBL) rig.legBL.rotation.x = -swing;
      if (rig.legBR) rig.legBR.rotation.x = swing;
      if (rig.armL) rig.armL.rotation.x = -swing * 0.8;
      if (rig.armR) {
        rig.armR.rotation.x = data.windupTimer > 0 ? -1.4 : swing * 0.8;
      }
      data.windupTimer = Math.max(0, data.windupTimer - dt);
    }
    this.syncSavedEntities();
  }

  private damagePlayer(rawDmg: number, sourceX?: number, sourceZ?: number): void {
    if (!this.world || this.world.settings.mode !== 'survival') return;
    const player = this.world.player, held = this.getHeldItem();
    const dx = (sourceX ?? player.x) - player.x, dz = (sourceZ ?? player.z) - player.z;
    const sourceDistance = Math.hypot(dx, dz);
    const facingDot = sourceDistance > 0.001 ? (dx * Math.sin(player.yaw) + dz * Math.cos(player.yaw)) / sourceDistance : -1;
    if (this.mouseRight && held?.key === 'shield' && facingDot < -0.35) {
      player.hotbar[player.selectedSlot] = damageToolDurability(held);
      this.callbacks.onInventoryChange(); this.sound.playChime();
      this.emitParticles(player.x, player.y + 1, player.z, '#b7a17b', 5, 1.2); return;
    }
    const armor = computeArmorPoints(this.world.player.armor);
    const mitigation = 1 - armor * 0.025;
    const dmg = Math.max(0.5, rawDmg * mitigation);
    this.world.player.health = Math.max(0, this.world.player.health - dmg);
    this.damageFlash = 0.45;
    this.trauma = Math.min(1, this.trauma + 0.35);
    this.sound.playHit(true);
    if (this.world.player.health <= 0) {
      this.activeMode = 'gameover';
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
      this.callbacks.onPlayerDeath();
    }
  }

  private updateBlockLights(dt: number): void {
    if (!this.world) {
      this.blockLights.forEach((light) => { light.intensity = 0; });
      return;
    }
    if (this.activeMode !== 'playing') {
      if (this.activeMode !== 'paused') this.blockLights.forEach((light) => { light.intensity = 0; });
      return;
    }
    this.blockLightTimer += dt;
    if (this.blockLightTimer < 0.24) return;
    this.blockLightTimer = 0;

    const player = this.world.player;
    const minX = Math.floor(player.x) - 11, maxX = Math.floor(player.x) + 11;
    const minZ = Math.floor(player.z) - 11, maxZ = Math.floor(player.z) + 11;
    const minY = Math.max(1, Math.floor(player.y) - 8);
    const maxY = Math.min(CHUNK_HEIGHT - 2, Math.floor(player.y) + 8);
    const sources: { x: number; y: number; z: number; level: number; distance: number; key: string }[] = [];

    for (const chunk of this.chunks.values()) {
      const baseX = chunk.cx * CHUNK_SIZE, baseZ = chunk.cz * CHUNK_SIZE;
      if (baseX > maxX || baseX + CHUNK_SIZE - 1 < minX || baseZ > maxZ || baseZ + CHUNK_SIZE - 1 < minZ) continue;
      const fromX = Math.max(0, minX - baseX), toX = Math.min(CHUNK_SIZE - 1, maxX - baseX);
      const fromZ = Math.max(0, minZ - baseZ), toZ = Math.min(CHUNK_SIZE - 1, maxZ - baseZ);
      for (let y = minY; y <= maxY; y++) {
        for (let z = fromZ; z <= toZ; z++) {
          for (let x = fromX; x <= toX; x++) {
            const id = chunk.data[chunkIndex(x, y, z)];
            if (id === 0) continue;
            const def = BLOCK_BY_ID[id];
            const level = def?.emissive ?? 0;
            if (!def || level < 6) continue;
            const wx = baseX + x, wz = baseZ + z;
            const dx = wx + 0.5 - player.x, dy = y + 0.5 - (player.y + 1), dz = wz + 0.5 - player.z;
            const distance = dx * dx + dy * dy + dz * dz;
            if (distance > 144) continue;
            sources.push({ x: wx + 0.5, y: y + 0.5, z: wz + 0.5, level, distance, key: def.key });
          }
        }
      }
    }

    sources.sort((a, b) => a.distance - b.distance);
    for (let index = 0; index < this.blockLights.length; index++) {
      const light = this.blockLights[index];
      const source = sources[index];
      if (!source) {
        light.intensity = 0;
        continue;
      }
      const key = source.key;
      const color = key.includes('soul') ? '#79bfff'
        : key.includes('amethyst') ? '#bd8cff'
        : key === 'lava' || key.startsWith('lava_flow_') || key === 'magma_block' || key === 'fire' ? '#ff7a32'
        : key === 'glow_lichen' || key === 'sea_lantern' ? '#a9f4dd'
        : '#ffd39a';
      light.color.set(color);
      light.position.set(source.x, source.y, source.z);
      light.distance = 4.5 + source.level * 0.48;
      light.intensity = 0.35 + (source.level / 15) * 2.1;
    }
  }

  private updatePlayer(dt: number): void {
    if (!this.world) return;
    const p = this.world.player;
    const kb = this.settings.keyBindings;

    // Movement vector in camera horizontal plane
    let fwd = 0;
    let strafe = 0;
    if (this.keys.has(kb.forward) || this.keys.has('ArrowUp')) fwd += 1;
    if (this.keys.has(kb.backward) || this.keys.has('ArrowDown')) fwd -= 1;
    if (this.keys.has(kb.left) || this.keys.has('ArrowLeft')) strafe -= 1;
    if (this.keys.has(kb.right) || this.keys.has('ArrowRight')) strafe += 1;

    fwd += -this.mobileMove.y;
    strafe += this.mobileMove.x;

    const inputLen = Math.hypot(fwd, strafe);
    if (inputLen > 1) {
      fwd /= inputLen;
      strafe /= inputLen;
    }

    const sprinting = this.keys.has(kb.sprint) || this.mobileSprint;
    const swiftBoost = p.effects.some((e) => e.id === 'swiftness') ? 1.35 : 1.0;
    const moveSpeed = (p.isFlying ? FLY_SPEED : sprinting ? SPRINT_SPEED : WALK_SPEED) * swiftBoost;

    const sinY = Math.sin(p.yaw);
    const cosY = Math.cos(p.yaw);
    // Note: forward vector at yaw=0 is (0, 0, -1)
    const wishX = (-sinY * fwd + cosY * strafe) * moveSpeed;
    const wishZ = (-cosY * fwd - sinY * strafe) * moveSpeed;

    const accel = p.onGround || p.isFlying ? 14 : 6;
    p.vx = THREE.MathUtils.damp(p.vx, wishX, accel, dt);
    p.vz = THREE.MathUtils.damp(p.vz, wishZ, accel, dt);

    // Coyote time & jump buffer
    if (p.onGround) this.coyoteTimer = 0.1;
    else this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);

    if (p.isFlying) {
      let vy = 0;
      if (this.keys.has(kb.jump)) vy += 8.5;
      if (this.keys.has('ShiftLeft') || this.keys.has('KeyC')) vy -= 8.5;
      p.vy = THREE.MathUtils.damp(p.vy, vy, 12, dt);
    } else if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
      p.vy = JUMP_VELOCITY;
      p.onGround = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
    }

    const { landedSpeed } = stepBodyWithCollisions(p, dt, this.isSolidBlock, !p.isFlying, PLAYER_HALF_W, PLAYER_HEIGHT, this.getBlockCollisionHeight);
    if (landedSpeed > 11 && this.world.settings.mode === 'survival' && !p.isFlying) {
      this.damagePlayer(Math.round((landedSpeed - 10) * 0.9));
    }

    // Distance-synced footsteps & view bob
    const hSpeed = Math.hypot(p.vx, p.vz);
    if (p.onGround && hSpeed > 0.4) {
      this.stepDist += hSpeed * dt;
      this.bobPhase += hSpeed * dt * 2.1;
      if (this.stepDist > 1.75) {
        this.stepDist = 0;
        const under = BLOCK_BY_ID[this.getBlockAt(Math.floor(p.x), Math.floor(p.y - 0.3), Math.floor(p.z))];
        this.sound.playFootstep(under?.sound || 'grass');
      }
    }

    // Survival hunger, starvation, peaceful recovery, and effect timers
    if (this.world.settings.mode === 'survival') {
      if (this.world.settings.difficulty === 'peaceful') {
        // Peaceful difficulty keeps hunger full and restores health without starvation.
        p.hunger = p.maxHunger;
        p.saturation = Math.max(p.saturation, 5);
        p.health = Math.min(p.maxHealth, p.health + dt * 2);
        this.hungerDrainAccum = 0;
        this.starvationDamageAccum = 0;
      } else {
        this.hungerDrainAccum += dt * (sprinting && hSpeed > 1 ? 0.14 : 0.03);
        if (this.hungerDrainAccum > 1) {
          this.hungerDrainAccum = 0;
          if (p.saturation > 0) p.saturation = Math.max(0, p.saturation - 0.5);
          else p.hunger = Math.max(0, p.hunger - 0.5);
        }

        const starvation = tickStarvation(
          p.health,
          p.hunger,
          this.world.settings.difficulty,
          dt,
          this.starvationDamageAccum
        );
        p.health = starvation.health;
        this.starvationDamageAccum = starvation.elapsed;

        if (p.hunger >= 16 && p.health < p.maxHealth) {
          p.health = Math.min(p.maxHealth, p.health + dt * (this.settings.enabledMods.includes('fast_growth') ? 1.2 : 0.5));
        }
      }
    }

    for (let i = p.effects.length - 1; i >= 0; i--) {
      p.effects[i].remaining -= dt;
      if (p.effects[i].id === 'regen') {
        p.health = Math.min(p.maxHealth, p.health + dt * 1.4);
      }
      if (p.effects[i].remaining <= 0) p.effects.splice(i, 1);
    }

    // Keep chunks streaming smoothly around player
    const pcx = Math.floor(p.x / CHUNK_SIZE);
    const pcz = Math.floor(p.z / CHUNK_SIZE);
    const rd = this.isSoftwareGl ? 1 : Math.min(3, this.settings.renderDistance);
    for (let cz = pcz - rd; cz <= pcz + rd; cz++) {
      for (let cx = pcx - rd; cx <= pcx + rd; cx++) {
        if (!this.chunks.has(this.chunkKey(cx, cz))) {
          this.ensureChunk(cx, cz, true);
        }
      }
    }
    // Unload distant chunks to keep memory flat
    const unloadDist = rd + 2;
    for (const [k, ch] of Array.from(this.chunks.entries())) {
      if (Math.abs(ch.cx - pcx) > unloadDist || Math.abs(ch.cz - pcz) > unloadDist) {
        if (ch.opaqueMesh) { this.scene.remove(ch.opaqueMesh); ch.opaqueMesh.geometry.dispose(); }
        if (ch.cutoutMesh) { this.scene.remove(ch.cutoutMesh); ch.cutoutMesh.geometry.dispose(); }
        if (ch.waterMesh) { this.scene.remove(ch.waterMesh); ch.waterMesh.geometry.dispose(); }
        if (ch.lavaMesh) { this.scene.remove(ch.lavaMesh); ch.lavaMesh.geometry.dispose(); }
        this.chunks.delete(k);
      }
    }

    this.syncCameraToPlayer(dt);

    // Block & entity raycast targeting
    this.camera.getWorldDirection(_v1);
    const eyeX = p.x;
    const eyeY = p.y + PLAYER_EYE_HEIGHT;
    const eyeZ = p.z;
    this.targetHit = raycastVoxels(eyeX, eyeY, eyeZ, _v1.x, _v1.y, _v1.z, 5.5, this.getBlockAt, (id) => {
      if (id === 0) return false;
      const d = BLOCK_BY_ID[id];
      return !!d && !d.liquid;
    });
    this.targetEntityId = this.raycastEntity(eyeX, eyeY, eyeZ, _v1.x, _v1.y, _v1.z, this.targetHit ? this.targetHit.distance : 4.2);

    if (this.targetHit) {
      this.selectionBox.visible = true;
      this.selectionBox.position.set(this.targetHit.x + 0.5, this.targetHit.y + 0.5, this.targetHit.z + 0.5);
    } else {
      this.selectionBox.visible = false;
    }

    // Continuous mining when left mouse button held
    if (this.mouseLeft) {
      if (this.targetEntityId && this.swingTimer <= 0) {
        this.attackEntity(this.targetEntityId);
      } else if (this.targetHit) {
        const hit = this.targetHit;
        const bDef = BLOCK_BY_ID[hit.blockId];
        if (bDef && bDef.hardness >= 0) {
          if (this.world.settings.mode === 'creative') {
            this.breakBlock(hit.x, hit.y, hit.z, hit.blockId);
          } else {
            if (!this.miningBlock || this.miningBlock.x !== hit.x || this.miningBlock.y !== hit.y || this.miningBlock.z !== hit.z) {
              this.miningBlock = { x: hit.x, y: hit.y, z: hit.z, progress: 0, blockId: hit.blockId };
            }
            const held = this.getHeldItem();
            const hDef = held ? ITEM_BY_KEY[held.key] : null;
            const speed = hDef && hDef.toolKind === bDef.preferredTool ? (hDef.miningSpeed || 1.5) : 1.0;
            this.miningBlock.progress += (dt * speed) / Math.max(0.15, bDef.hardness);
            this.swingTimer = Math.max(this.swingTimer, 0.14);
            if (this.miningBlock.progress >= 1) {
              this.breakBlock(hit.x, hit.y, hit.z, hit.blockId);
            }
          }
        }
      }
    } else {
      this.miningBlock = null;
    }

    // Swing animation for held item
    this.updateHandItem();
    this.swingTimer = Math.max(0, this.swingTimer - dt);
    const swingRot = Math.sin(this.swingTimer * 18) * 0.55;
    this.handGroup.position.set(
      0.46 + Math.cos(this.bobPhase) * 0.018,
      -0.38 + Math.abs(Math.sin(this.bobPhase)) * 0.022,
      -0.68 - Math.sin(this.swingTimer * 12) * 0.12
    );
    this.handGroup.rotation.set(-0.35 - swingRot, 0.4 + swingRot * 0.5, 0);
  }

  private syncCameraToPlayer(dt: number): void {
    if (!this.world) return;
    const p = this.world.player;
    this.trauma = Math.max(0, this.trauma - dt * 2.4);
    const shake = this.trauma * this.trauma * 0.04;
    const bobY = p.onGround ? Math.sin(this.bobPhase) * 0.045 : 0;

    this.camera.position.set(p.x, p.y + PLAYER_EYE_HEIGHT + bobY, p.z);
    _euler.set(
      p.pitch + (Math.random() - 0.5) * shake,
      p.yaw + (Math.random() - 0.5) * shake,
      (Math.random() - 0.5) * shake * 0.5,
      'YXZ'
    );
    this.camera.quaternion.setFromEuler(_euler);
  }

  private emitHud(): void {
    if (!this.world) return;
    const p = this.world.player;
    const biomeId = getBiomeAt(Math.floor(p.x), Math.floor(p.z), this.worldSeedNum);
    const tDef = this.targetHit ? BLOCK_BY_ID[this.targetHit.blockId] : null;
    const tEntity = this.targetEntityId ? this.entities.get(this.targetEntityId)?.data : null;

    // Nearest villager check for [F/RMB] trade prompt
    let nearbyNpc: PlayerHudSnapshot['nearbyNpc'] = null;
    for (const { data } of this.entities.values()) {
      if (data.kind === 'villager' && Math.hypot(data.x - p.x, data.z - p.z) < 4.5) {
        nearbyNpc = { id: data.id, name: data.name, kind: data.kind, canTrade: true };
        break;
      }
    }

    let smpFactionCounts: PlayerHudSnapshot['smpFactionCounts'];
    let smpFactionName: string | undefined;
    if (this.smpEvent && this.smpSession) {
      const counts = this.getSmpAiCounts();
      smpFactionCounts = this.smpEvent.factions.map((f) => ({
        id: f.id,
        name: f.name,
        color: f.accent,
        count: (counts[f.id] || 0) + (this.smpSession?.factionId === f.id ? 1 : 0),
      }));
      smpFactionName = this.smpEvent.factions.find((f) => f.id === this.smpSession?.factionId)?.name;
    }

    this.callbacks.onHudUpdate({
      health: p.health,
      maxHealth: p.maxHealth,
      hunger: p.hunger,
      maxHunger: p.maxHunger,
      armorPoints: computeArmorPoints(p.armor),
      xp: p.xp,
      level: p.level,
      x: Math.round(p.x),
      y: Math.round(p.y),
      z: Math.round(p.z),
      biome: this.smpEvent ? this.smpEvent.name : BIOME_LABELS[biomeId],
      worldTime: this.world.settings.worldTime,
      weather: this.world.settings.weather,
      selectedSlot: p.selectedSlot,
      targetBlockName: tDef?.name || null,
      targetBlockKey: tDef?.key || null,
      targetEntityName: tEntity ? `${tEntity.isAi && tEntity.kind === 'fighter' ? '[AI] ' : ''}${tEntity.name}` : null,
      mode: this.world.settings.mode,
      isFlying: p.isFlying,
      pointerLocked: this.pointerLocked,
      fps: this.currentFps,
      loadedChunks: this.chunks.size,
      entityCount: this.entities.size,
      damageFlash: this.damageFlash,
      miningProgress: this.miningBlock?.progress || 0,
      activeEffect: p.effects[0]?.name || null,
      smpPaused: this.smpSession?.paused,
      smpFactionName,
      smpFactionCounts,
      smpMatchTime: this.smpMatchTime,
      nearbyNpc,
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const rawDt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

      this.fpsAccum += rawDt;
      this.fpsFrames++;
      if (this.fpsAccum >= 0.5) {
        this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
        this.fpsAccum = 0;
        this.fpsFrames = 0;
      }

      if (this.dirtyChunks.size > 0) {
        this.rebuildDirtyChunks(this.isSoftwareGl ? 2 : 3);
      }

      if (this.activeMode === 'title') {
        // Live world camera flyover on Launcher — always cleared well above local terrain
        this.titleAngle += dt * 0.14;
        const r = 17;
        const camX = Math.cos(this.titleAngle) * r + 7;
        const camZ = Math.sin(this.titleAngle) * r + 6;
        const groundUnderCam = getTerrainHeight(Math.floor(camX), Math.floor(camZ), this.worldSeedNum, false);
        const camY = Math.max(33, groundUnderCam + 9) + Math.sin(this.titleAngle * 1.3) * 1.0;
        this.camera.position.set(camX, camY, camZ);
        this.camera.lookAt(7, 26.5, 5);
        this.handGroup.visible = false;
        this.selectionBox.visible = false;
        this.cloudsGroup.position.x = (this.cloudsGroup.position.x + dt * 0.5) % 40;
      } else if (this.activeMode === 'playing') {
        this.handGroup.visible = true;
        this.damageFlash = Math.max(0, this.damageFlash - dt * 1.6);

        if (this.hitstopTimer > 0) {
          this.hitstopTimer -= dt;
        } else {
          if (this.smpEvent && this.smpSession && !this.smpSession.paused) {
            this.smpMatchTime += dt;
          }
          this.updatePlayer(dt);
          this.updateEntities(dt);
          this.updateNaturalWildlife(dt);
          this.updateProjectiles(dt);
          this.updateDroppedItems(dt);
          this.updateDayNightAndWeather(dt);
          this.updateSugarCaneGrowth(dt);
          this.updateSaplingGrowth(dt);
          this.updateCropGrowth(dt);
          this.updateFallingBlocks(dt);
          this.updateWaterFlow(dt);
          this.updateLavaFlow(dt);
          this.updateRedstoneNetworks(dt);
          this.updateFishing(dt);
          this.updateDimensionPortals(dt);
        }
        this.updateParticles(dt);

        this.hudEmitAccum += dt;
        if (this.hudEmitAccum >= 0.12) {
          this.hudEmitAccum = 0;
          this.emitHud();
        }
        this.autosaveAccum += dt;
        if (this.autosaveAccum > 20) {
          this.autosaveAccum = 0;
        }
      }

      this.updateBlockLights(dt);

      if (!this.contextLost) {
        this.renderer.render(this.scene, this.camera);
      }

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 16);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private onKeyDown = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (this.activeMode !== 'playing') return;

    this.keys.add(e.code);
    const kb = this.settings.keyBindings;

    if (e.code === kb.jump || e.code === 'Space') {
      e.preventDefault();
      this.jumpBufferTimer = 0.14;
    }
    if (e.code === kb.fly && this.world?.settings.mode === 'creative') {
      this.world.player.isFlying = !this.world.player.isFlying;
      this.emitHud();
    }
    if (e.code === kb.pause || e.code === 'Escape' || e.code === 'KeyP') {
      this.callbacks.onRequestPause();
    }
    if (e.code.startsWith('Digit')) {
      const idx = parseInt(e.code.slice(5), 10) - 1;
      if (idx >= 0 && idx < 9) this.selectHotbarSlot(idx);
    }

    // Quick-swap between a sword and mace in the hotbar (F key).
    if (e.code === 'KeyF' && !e.repeat && this.world) {
      const target = findQuickSwapSlot(this.world.player.hotbar, this.world.player.selectedSlot);
      if (target >= 0) {
        e.preventDefault();
        this.selectHotbarSlot(target);
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onMouseMove = (e: MouseEvent) => {
    if (this.activeMode !== 'playing' || !this.world) return;
    const sens = 0.0024 * this.settings.sensitivity;
    if (this.pointerLocked) {
      this.world.player.yaw -= e.movementX * sens;
      this.world.player.pitch = Math.max(-1.48, Math.min(1.48, this.world.player.pitch - e.movementY * sens));
    } else if (this.dragLooking) {
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.world.player.yaw -= dx * sens * 1.4;
      this.world.player.pitch = Math.max(-1.48, Math.min(1.48, this.world.player.pitch - dy * sens * 1.4));
    }
  };

  private onMouseDown = (e: MouseEvent) => {
    if (this.activeMode !== 'playing') return;
    this.sound.unlock();
    if (e.button === 0) {
      this.mouseLeft = true;
      this.dragLooking = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      if (!this.pointerLocked && this.targetEntityId) {
        this.attackEntity(this.targetEntityId);
      }
    } else if (e.button === 2) {
      this.mouseRight = true;
      this.handleRightClickAction();
    }
  };

  private onMouseUp = (e: MouseEvent) => {
    if (e.button === 0) {
      this.mouseLeft = false;
      this.dragLooking = false;
    } else if (e.button === 2) {
      this.mouseRight = false;
    }
  };

  private onWheel = (e: WheelEvent) => {
    if (this.activeMode !== 'playing' || !this.world) return;
    const dir = e.deltaY > 0 ? 1 : -1;
    const next = (this.world.player.selectedSlot + dir + 9) % 9;
    this.selectHotbarSlot(next);
  };

  private onContextMenu = (e: MouseEvent) => {
    if (this.activeMode === 'playing') e.preventDefault();
  };

  private onPointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitHud();
  };

  private onWindowBlur = () => {
    this.keys.clear();
    this.mouseLeft = false;
    this.mouseRight = false;
    this.dragLooking = false;
  };

  private onResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
  };

  private onContextRestored = () => {
    this.contextLost = false;
    this.rebuildAtlas(this.settings.resourcePack);
  };

  private attachEvents(): void {
    const el = this.renderer.domElement;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('blur', this.onWindowBlur);
    window.addEventListener('resize', this.onResize);
    el.addEventListener('mousedown', this.onMouseDown);
    el.addEventListener('wheel', this.onWheel, { passive: true });
    el.addEventListener('contextmenu', this.onContextMenu);
    el.addEventListener('webglcontextlost', this.onContextLost);
    el.addEventListener('webglcontextrestored', this.onContextRestored);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.sound.stopAmbientMusic();

    const el = this.renderer.domElement;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('blur', this.onWindowBlur);
    window.removeEventListener('resize', this.onResize);
    el.removeEventListener('mousedown', this.onMouseDown);
    el.removeEventListener('wheel', this.onWheel);
    el.removeEventListener('contextmenu', this.onContextMenu);
    el.removeEventListener('webglcontextlost', this.onContextLost);
    el.removeEventListener('webglcontextrestored', this.onContextRestored);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);

    this.clearWorld();
    this.blockLights.forEach((light) => this.scene.remove(light));
    this.blockLights = [];
    this.handToolGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
    this.skyDome.geometry.dispose();
    (this.skyDome.material as THREE.Material).dispose();
    this.starsPoints.geometry.dispose();
    (this.starsPoints.material as THREE.Material).dispose();
    this.atlasTexture?.dispose();
    this.opaqueMat?.dispose();
    this.cutoutMat?.dispose();
    this.waterMat?.dispose();
    this.lavaMat?.dispose();
    this.handSolidMat?.dispose();
    this.handTexMat?.dispose();
    this.renderer.dispose();
    if (el.parentElement) el.parentElement.removeChild(el);
  }
}
