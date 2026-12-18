import { CustomKit, SmpEvent, SmpSessionConfig } from './types';

export interface CommandSpec {
  name: string;
  usage: string;
  description: string;
  adminOnly?: boolean;
}

export const COMMAND_LIST: CommandSpec[] = [
  { name: '/help', usage: '/help', description: 'Show all available UnstableSMP commands' },
  { name: '/pause', usage: '/pause', description: 'Pause the battle simulation', adminOnly: true },
  { name: '/play', usage: '/play', description: 'Resume the battle simulation', adminOnly: true },
  { name: '/team', usage: '/team <faction_id>', description: 'Switch to a named faction in this event' },
  { name: '/kit', usage: '/kit <kit_name_or_id>', description: 'Equip a saved or default kit' },
  { name: '/kits', usage: '/kits', description: 'List all available kits' },
  { name: '/players', usage: '/players', description: 'Show active player and [AI] counts by faction' },
  { name: '/spectate', usage: '/spectate', description: 'Toggle spectator flight mode' },
  { name: '/spawn', usage: '/spawn', description: 'Return to your faction spawn point' },
  { name: '/ready', usage: '/ready', description: 'Mark yourself ready for the match' },
  { name: '/unready', usage: '/unready', description: 'Clear your ready status' },
  { name: '/vote', usage: '/vote <day|night|restart|skip>', description: 'Cast a local event vote' },
  { name: '/rules', usage: '/rules', description: 'Display current event rules' },
  { name: '/time', usage: '/time <day|sunset|night|0-24000>', description: 'Set world time of day', adminOnly: true },
  { name: '/restart', usage: '/restart', description: 'Reset the arena match and respawn entities', adminOnly: true },
  { name: '/end', usage: '/end', description: 'End the active match and return to lobby', adminOnly: true },
];

export interface CommandContext {
  isAdmin: boolean;
  playerName: string;
  smpEvent: SmpEvent | null;
  smpSession: SmpSessionConfig | null;
  kits: CustomKit[];
  aiCountsByFaction: Record<string, number>;
}

export interface CommandResult {
  ok: boolean;
  message: string;
  action?:
    | { type: 'set_paused'; paused: boolean }
    | { type: 'set_team'; factionId: string }
    | { type: 'equip_kit'; kit: CustomKit }
    | { type: 'toggle_spectate' }
    | { type: 'spawn' }
    | { type: 'set_ready'; ready: boolean }
    | { type: 'set_time'; time: number }
    | { type: 'restart' }
    | { type: 'end' }
    | { type: 'vote'; option: string };
}

export function getCommandSuggestions(input: string): CommandSpec[] {
  const q = input.trim().toLowerCase();
  if (!q.startsWith('/')) return [];
  const head = q.split(/\s+/)[0];
  return COMMAND_LIST.filter((c) => c.name.startsWith(head));
}

export function executeCommand(raw: string, ctx: CommandContext): CommandResult {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/')) {
    return { ok: true, message: `${ctx.playerName}: ${trimmed}` };
  }

  const parts = trimmed.split(/\s+/);
  const cmd = parts[0].toLowerCase();
  const arg = parts.slice(1).join(' ').trim();

  const spec = COMMAND_LIST.find((c) => c.name === cmd);
  if (!spec) {
    return { ok: false, message: `Unknown command "${cmd}". Type /help for options.` };
  }

  if (spec.adminOnly && !ctx.isAdmin) {
    return { ok: false, message: `Permission denied: ${cmd} requires host/admin privileges.` };
  }

  switch (cmd) {
    case '/help':
      return {
        ok: true,
        message: COMMAND_LIST.map((c) => `${c.usage}${c.adminOnly ? ' [admin]' : ''}`).join(' · '),
      };
    case '/pause':
      return { ok: true, message: 'Match simulation paused.', action: { type: 'set_paused', paused: true } };
    case '/play':
      return { ok: true, message: 'Match simulation resumed.', action: { type: 'set_paused', paused: false } };
    case '/team': {
      if (!ctx.smpEvent) return { ok: false, message: 'Factions are only active in UnstableSMP events.' };
      if (!arg) {
        return {
          ok: true,
          message: `Factions: ${ctx.smpEvent.factions.map((f) => `${f.id} (${f.name})`).join(', ')}`,
        };
      }
      const match = ctx.smpEvent.factions.find(
        (f) => f.id.toLowerCase() === arg.toLowerCase() || f.name.toLowerCase() === arg.toLowerCase()
      );
      if (!match) {
        return { ok: false, message: `Faction "${arg}" not found. Try: ${ctx.smpEvent.factions.map((f) => f.id).join(', ')}` };
      }
      return { ok: true, message: `Joined faction ${match.name}.`, action: { type: 'set_team', factionId: match.id } };
    }
    case '/kits':
      return { ok: true, message: `Kits: ${ctx.kits.map((k) => k.name).join(', ')}` };
    case '/kit': {
      if (!arg) return { ok: false, message: 'Usage: /kit <name>. Use /kits to list.' };
      const kit = ctx.kits.find(
        (k) => k.id.toLowerCase() === arg.toLowerCase() || k.name.toLowerCase().includes(arg.toLowerCase())
      );
      if (!kit) return { ok: false, message: `Kit "${arg}" not found.` };
      return { ok: true, message: `Equipped kit: ${kit.name}.`, action: { type: 'equip_kit', kit } };
    }
    case '/players': {
      if (!ctx.smpEvent) return { ok: true, message: `1 Player (${ctx.playerName}) in local world.` };
      const summary = ctx.smpEvent.factions
        .map((f) => {
          const aiCount = ctx.aiCountsByFaction[f.id] ?? 0;
          const isYou = ctx.smpSession?.factionId === f.id ? ' + You' : '';
          return `${f.name}: ${aiCount} [AI]${isYou}`;
        })
        .join(' | ');
      return { ok: true, message: `Local Match Roster — ${summary}` };
    }
    case '/spectate':
      return { ok: true, message: 'Toggled spectator mode.', action: { type: 'toggle_spectate' } };
    case '/spawn':
      return { ok: true, message: 'Teleported to spawn point.', action: { type: 'spawn' } };
    case '/ready':
      return { ok: true, message: `${ctx.playerName} is ready.`, action: { type: 'set_ready', ready: true } };
    case '/unready':
      return { ok: true, message: `${ctx.playerName} is no longer ready.`, action: { type: 'set_ready', ready: false } };
    case '/vote': {
      const opt = arg.toLowerCase();
      if (!['day', 'night', 'restart', 'skip'].includes(opt)) {
        return { ok: false, message: 'Usage: /vote <day|night|restart|skip>' };
      }
      if (opt === 'day') return { ok: true, message: `Voted for day — time set to noon.`, action: { type: 'set_time', time: 6000 } };
      if (opt === 'night') return { ok: true, message: `Voted for night — time set to midnight.`, action: { type: 'set_time', time: 18000 } };
      if (opt === 'restart') return { ok: true, message: `Vote passed — restarting match.`, action: { type: 'restart' } };
      return { ok: true, message: `Recorded vote: ${opt}.`, action: { type: 'vote', option: opt } };
    }
    case '/rules':
      if (!ctx.smpEvent) return { ok: true, message: 'Standard sandbox rules active.' };
      return { ok: true, message: `Rules for ${ctx.smpEvent.name}: ${ctx.smpEvent.rules.join(' · ')}` };
    case '/time': {
      if (!arg) return { ok: false, message: 'Usage: /time <day|sunset|night|0-24000>' };
      let val = Number(arg);
      if (arg.toLowerCase() === 'day') val = 6000;
      else if (arg.toLowerCase() === 'sunset') val = 12200;
      else if (arg.toLowerCase() === 'night') val = 18000;
      else if (Number.isNaN(val)) return { ok: false, message: 'Invalid time value.' };
      val = ((Math.round(val) % 24000) + 24000) % 24000;
      return { ok: true, message: `World time set to ${val}.`, action: { type: 'set_time', time: val } };
    }
    case '/restart':
      return { ok: true, message: 'Restarting arena match...', action: { type: 'restart' } };
    case '/end':
      return { ok: true, message: 'Ending match and returning to lobby.', action: { type: 'end' } };
    default:
      return { ok: false, message: 'Command not implemented.' };
  }
}
