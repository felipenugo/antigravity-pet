// Shared ambient types for TypeScript `checkJs` across Antigravity Pet.

export type GateMode = 'auto' | 'smart' | 'all';

export type PetStatus = 'idle' | 'sleeping' | 'thinking' | 'working' | 'approval' | 'done' | 'error';

export type PanelMode = 'default' | 'new-chat' | 'settings';

export type ToolStatus = 'pending' | 'running' | 'done' | 'denied' | 'error' | 'app' | 'cancelled';

export interface ToolEntry {
  id: string;
  name: string;
  label: string;
  detail: string;
  icon: string;
  status: ToolStatus;
  at: number;
  error?: string;
}

export interface TokenUsage {
  input: number;
  output: number;
  cacheRead: number;
  total: number;
}

export interface PetSession {
  id: string;
  title: string;
  titleSource?: 'none' | 'prompt' | 'antigravity';
  status: PetStatus;
  statusText: string;
  currentTool: { name: string; label: string; detail: string; icon: string } | null;
  recentTools: ToolEntry[];
  lastPrompt: string;
  lastResponse: string;
  model: string;
  tokens: TokenUsage;
  stepCount: number;
  errorText: string;
  queuedFollowUp: string;
  acknowledged: boolean;
  isDemo: boolean;
  createdViaPet?: boolean;
  startedAt: number;
  turnStartedAt: number;
  updatedAt: number;
  allowedTools: Set<string>;
}

export interface PendingApproval {
  id: string;
  conversationId: string;
  sessionTitle?: string;
  toolName: string;
  args: Record<string, unknown>;
  label: string;
  detail: string;
  icon: string;
  createdAt: number;
  expiresAt?: number;
  isDemo: boolean;
}

export interface PetSettings {
  gateMode: GateMode;
  petId: string;
  muted: boolean;
  shortcut: string;
  autoLaunch: boolean;
  launchAtLogin: boolean;
  notifications: boolean;
  anchor: { x: number; y: number } | null;
  lastQuitAt: number;
}

export interface AggregateState {
  status: PetStatus;
  statusText: string;
  sessionId: string;
  activeCount?: number;
}

export interface SoundCue {
  type: 'approval' | 'done' | 'error' | 'pat';
  seq: number;
}

export interface PublicState {
  version: string;
  aggregate: AggregateState;
  sessions: PetSession[];
  pendingApprovals: PendingApproval[];
  settings: PetSettings;
  soundCue: SoundCue | null;
  hasConversationApi: boolean;
  serverTime: number;
}

export interface PetCatalogItem {
  id: string;
  name: string;
  description: string;
  source: 'builtin' | 'custom' | 'codex';
  format: 'builtin' | 'codex-sheet';
  spriteVersion?: number;
  cellWidth?: number;
  cellHeight?: number;
}

export interface ConversationSummary {
  id: string;
  title: string;
  runState: string;
  updatedAt: string;
}

export interface LsEnv {
  address: string;
  csrfToken: string;
  projectId?: string;
}

export interface BootstrapInfo {
  port: number;
  token: string;
  initialMode: PanelMode;
}

export interface PetApi {
  getBootstrap: () => Promise<BootstrapInfo>;
  dragStart: () => void;
  dragMove: () => void;
  dragEnd: () => void;
  togglePanel: () => void;
  openPanel: (mode?: PanelMode) => void;
  closePanel: () => void;
  openQuickChat: () => void;
  closeQuickChat: () => void;
  setHoverExpanded: (expanded: boolean) => void;
  focusAntigravity: () => Promise<{ ok: boolean; platform: string; error?: string | null }>;
  copyText: (text: string) => Promise<boolean>;
  showContextMenu: () => void;
  hidePet: () => void;
  onPanelMode: (cb: (mode: PanelMode) => void) => () => void;
  onChatOpen: (cb: (payload: Record<string, unknown>) => void) => () => void;
  onChatTail: (cb: (side: 'top' | 'bottom') => void) => () => void;
  onPreviewHover: (cb: (on: boolean) => void) => () => void;
  onPreviewHoverAnim: (cb: (on: boolean) => void) => () => void;
  onPreviewDrag: (cb: (on: boolean) => void) => () => void;
  onPreviewState: (cb: (st: { status?: PetStatus } | null) => void) => () => void;
}

export interface PetSoundApi {
  muted: boolean;
  play: (type: 'approval' | 'done' | 'error' | 'pat') => void;
}

export interface PixelPetRendererInstance {
  petId: string;
  status: PetStatus;
  setState: (opts: {
    petId?: string;
    status?: PetStatus;
    hasUnread?: boolean;
    spriteUrl?: string;
    cellWidth?: number;
    cellHeight?: number;
  }) => void;
  setHovered: (on: boolean) => void;
  setDragging: (on: boolean) => void;
  pat: () => void;
}

export interface PetSpritesApi {
  hasBuiltin: (petId: string) => boolean;
  getSpriteCanvas: (petId: string, pose: string) => HTMLCanvasElement;
  drawGroundShadow: (
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    alpha?: number,
  ) => void;
}

declare global {
  interface Window {
    petApi?: PetApi;
    petSound: PetSoundApi;
    PetSprites: PetSpritesApi;
    PixelPetRenderer: new (canvas: HTMLCanvasElement) => PixelPetRendererInstance;
    renderPetThumbnailDataUrl: (petId: string, size?: number) => string;
    escapeHtml: (s: unknown) => string;
    renderMiniMarkdown: (text: unknown) => string;
  }
}
