import type { IconType } from '@astryxdesign/core/Icon';
import type { AcpAgentId, AgentCatalogId, HarnessId } from '@studio/events';
import type { LucideIcon, LucideProps } from 'lucide-react';
import { AppWindow, ArrowLeft, ArrowRight, ArrowUpRight, BadgeCheck, Bell, Bot, BrainCircuit, BringToFront, Check, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, CirclePlay, CircleQuestionMark, CircleStop, Clock, CloudDownload, CloudUpload, Code, Command, Copy, Cpu, Ellipsis, FilePlus, Files, Focus, Folder, FolderPlus, GitBranch, GitFork, GitMerge, Hammer, Hand, ImagePlus, Images, Info, LayoutGrid, Lightbulb, LoaderCircle, LogOut, Maximize, MessageCircleQuestionMark, Minus, Monitor, Mouse, MousePointer2, MousePointerClick, PanelLeft, PanelLeftClose, PanelRight, PanelRightClose, PanelTop, Paperclip, Pause, Pencil, Play, Plug, Plus, Redo2, RotateCw, Ruler, Search, SendToBack, Server, Settings, Shapes, Share, Smartphone, Sparkles, SquareCode, SquareDashed, SquareMousePointer, SquarePen, SquareTerminal, Star, Tablet, Terminal, Trash2, TriangleAlert, Type, Undo2, Volume2, VolumeOff, Waypoints, X, Zap, ZoomIn, ZoomOut } from 'lucide-react';

/** `mode` is dropped because React types it as `string` on SVG props; stroke is the app's 1.5. */
const raw = (Base: LucideIcon) => ({ mode: _mode, color, ...rest }: LucideProps) => (
  <Base strokeWidth={1.5} color={color === undefined || color === 'inherit' ? 'currentColor' : color} {...rest} />
);

function glyph(Base: LucideIcon, name: string): IconType {
  return Object.assign(raw(Base), { displayName: name });
}

export const PlusIcon = glyph(Plus, 'PlusIcon');
export const ReloadIcon = glyph(RotateCw, 'ReloadIcon');
export const WindowGlyph = glyph(AppWindow, 'WindowGlyph');
export const ServerGlyph = glyph(Server, 'ServerGlyph');
export const ChipGlyph = glyph(Cpu, 'ChipGlyph');
/** The designs-row glyph for an artifact (`sidebar/designRow.ts`). */
export const PlaygroundGlyph = glyph(Shapes, 'PlaygroundGlyph');
export const MinusIcon = glyph(Minus, 'MinusIcon');
export const QuestionWaitingGlyph = glyph(MessageCircleQuestionMark, 'QuestionWaitingGlyph');
export const AddInspirationGlyph = glyph(ImagePlus, 'AddInspirationGlyph');
export const ScrollKeyGlyph = glyph(Mouse, 'ScrollKeyGlyph');
export const PromptsTipGlyph = glyph(Sparkles, 'PromptsTipGlyph');
export const PlayGlyph = glyph(Play, 'PlayGlyph');
/** The sound picker's card auditions, and the Mute control beside them. */
export const PauseIcon = glyph(Pause, 'PauseIcon');
export const VolumeOnIcon = glyph(Volume2, 'VolumeOnIcon');
export const VolumeOffIcon = glyph(VolumeOff, 'VolumeOffIcon');
export const SquareCursorGlyph = glyph(SquareMousePointer, 'SquareCursorGlyph');
/** The composer's chips for the canvas's other kinds — slot props, where `GlyphText`
 *  and `GlyphImage` below are the same drawings raw, for the toolbar's elements (ONL-2486). */
export const TextGlyph = glyph(Type, 'TextGlyph');
export const ImageGlyph = glyph(Images, 'ImageGlyph');
/** The browser frame's back control: the design draws the Medium chevron. Not the registry's `chevronLeft` slot, which would change every library-drawn left chevron in the app. */
export const BackIcon = glyph(ChevronLeft, 'BackIcon');
/** Its mirror. `Medium` to match `BackIcon`: a pair on different chevron weights is visibly mismatched. */
export const ForwardIcon = glyph(ChevronRight, 'ForwardIcon');
/** The browser frame's overflow control. */
export const MoreIcon = glyph(Ellipsis, 'MoreIcon');
/** The address bar's open-externally affordance, revealed on hover. Matched to the design by its path data, not by name. */
export const OpenExternalIcon = glyph(ArrowUpRight, 'OpenExternalIcon');
export const FolderIcon = glyph(Folder, 'FolderIcon');

/** The band's left cluster and its rail toggles (ONL-2236). Open is the square with a divider; closed is the filled align bar. */
export const ProjectsIcon = glyph(LayoutGrid, 'ProjectsIcon');
export const NavBackIcon = glyph(ArrowLeft, 'NavBackIcon');
export const NavForwardIcon = glyph(ArrowRight, 'NavForwardIcon');
export const RailLeftOpenIcon = glyph(PanelLeft, 'RailLeftOpenIcon');
export const RailRightOpenIcon = glyph(PanelRight, 'RailRightOpenIcon');
export const RailLeftClosedIcon = glyph(PanelLeftClose, 'RailLeftClosedIcon');
export const RailRightClosedIcon = glyph(PanelRightClose, 'RailRightClosedIcon');

/** The mark on the top bar's Create PR control. */
export const GithubIcon = glyph(GitFork, 'GithubIcon');
export const StarIcon = glyph(Star, 'StarIcon');
/** The git-status pill's glyphs (ONL-2172): the right segment, and the per-state leading marks. */
export const BranchIcon = glyph(GitBranch, 'BranchIcon');
export const CloudUploadIcon = glyph(CloudUpload, 'CloudUploadIcon');
export const CloudDownloadIcon = glyph(CloudDownload, 'CloudDownloadIcon');
/** The selected artifact's export control beside its title (ONL-2744). */
export const ExportIcon = glyph(Share, 'ExportIcon');
export const MergedIcon = glyph(GitMerge, 'MergedIcon');
/** The chat header's way into the sound picker (ONL-2084). */
export const BellIcon = glyph(Bell, 'BellIcon');

/** The composer's attach control: the design's `Paperclip`, by name and by glyph. */
export const PaperclipIcon = glyph(Paperclip, 'PaperclipIcon');
/** The chat's "+" menu: slash commands. */
export const RunShortcutIcon = glyph(Zap, 'RunShortcutIcon');
export const StartBuildIcon = glyph(Hammer, 'StartBuildIcon');
export const EditIcon = glyph(Pencil, 'EditIcon');
export const TrashIcon = glyph(Trash2, 'TrashIcon');
export const CloseIcon = glyph(X, 'CloseIcon');
/** The tab strip's ✕ — the design's `X`, a smaller drawing than
 *  `CloseIcon`, not the same glyph at a smaller size. */
export const CloseSmallIcon = glyph(X, 'CloseSmallIcon');
export const ConnectorsIcon = glyph(Plug, 'ConnectorsIcon');
/** The send control's arrow, passed through `ChatSendButton`'s `sendIcon` slot: re-pointing the registry's `arrowUp` would change every library-drawn up arrow in the app. */
export const SendArrowIcon = glyph(ArrowRight, 'SendArrowIcon');
/** The model/effort menu's checkmark — the running model and its effort level. */
export const CheckIcon = glyph(Check, 'CheckIcon');
/** A settled check on the onboarding machine list — the ringed tick of the design (ONL-3111). */
export const CircleCheckIcon = glyph(CircleCheck, 'CircleCheckIcon');

export const PhoneIcon = glyph(Smartphone, 'PhoneIcon');
export const TabletIcon = glyph(Tablet, 'TabletIcon');
export const DesktopIcon = glyph(Monitor, 'DesktopIcon');
/** The response row's copy control: the registry's own `copy` glyph is illegible at the row's size. */
export const CopyIcon = glyph(Copy, 'CopyIcon');
export const ElementSelectionIcon = glyph(
  SquareDashed,
  'ElementSelectionIcon',
);
export const ElementPickerIcon = glyph(MousePointerClick, 'ElementPickerIcon');

// ONBOARDING — the agent row, in the design's own order, and the import-source row.
export const ClaudeMarkIcon = glyph(Bot, 'ClaudeMarkIcon');
export const OpenAiMarkIcon = glyph(BrainCircuit, 'OpenAiMarkIcon');
const OpenCodeMarkIcon = glyph(SquareTerminal, 'OpenCodeMarkIcon');

const TerminalAgentMarkIcon = glyph(Terminal, 'TerminalAgentMarkIcon');

/** The mark for a detected CLI. Claude and OpenAI keep their marks, opencode its own, every other CLI one terminal glyph. */
export function engineMarkIcon(id: AgentCatalogId): IconType {
  switch (id) {
    case 'claude':
      return ClaudeMarkIcon;
    case 'codex':
      return OpenAiMarkIcon;
    case 'opencode':
      return OpenCodeMarkIcon;
    default:
      return TerminalAgentMarkIcon;
  }
}

/** The mark for the runtime this session runs. Each arm returns a module-level glyph, so slot props do not see a new component per render. Absence reads as Claude, matching `SessionState.harnessId`; acp never does. */
export function modelMarkIcon(harnessId: HarnessId | undefined, acpAgent?: AcpAgentId): IconType {
  if (harnessId === 'acp') return acpAgent === undefined ? TerminalAgentMarkIcon : engineMarkIcon(acpAgent);
  return harnessId === 'codex' ? OpenAiMarkIcon : ClaudeMarkIcon;
}

export const AiProvidersIcon = glyph(Waypoints, 'AiProvidersIcon');

export const BlankProjectIcon = glyph(FilePlus, 'BlankProjectIcon');


export const GlyphSelect = raw(MousePointer2);

export const GlyphPan = raw(Hand);

/** The frame tool: the same drawing as `WindowGlyph`, raw because the toolbar builds its glyphs as elements. */
export const GlyphFrame = raw(AppWindow);
export const GlyphSection = raw(SquareDashed);
export const SectionGlyph = glyph(SquareDashed, 'SectionGlyph');

export const GlyphText = raw(Type);

export const GlyphImage = raw(Images);

/** The artifact tool — the same drawing the Designs row and the chat chip wear (`PlaygroundGlyph`), raw here because the toolbar builds its glyphs as elements (ONL-2568). */
export const GlyphArtifact = raw(Shapes);

/** The idle run control — solid triangle in a circle. */
export const GlyphPlayCircle = raw(CirclePlay);

/** The starting run control — rounded square in a circle. */
export const GlyphStopCircle = raw(CircleStop);

/** The in-flight run control. Takes a `size` like its two siblings above, so
 *  the three states of one control are drawn identically. */
export const GlyphLoadingCircle = raw(LoaderCircle);

/** The card's attention marks, RAW so it can set 14 — `Icon` has no 14 rung.
 *  `CloseIcon` above is the same cross for slot props. */
export const GlyphCross = raw(X);
export const GlyphCircleInfo = raw(Info);

// The projects view's sidebar (ONL-1908), under the design file's own icon names.

/** `Recent Projects`. Not `HistoryIcon` — the design draws a plain clock face. */
export const ClockIcon = glyph(Clock, 'ClockIcon');
/** The sidebar's blank-project door (ONL-2152), a row beside Recent. */
export const NewDraftIcon = glyph(SquarePen, 'NewDraftIcon');
export const SettingsIcon = glyph(Settings, 'SettingsIcon');

/** A workspace row. The CLOSED folder, matching the top bar's `FolderIcon`. */
export const Folder2Icon = glyph(Folder, 'Folder2Icon');

/** The trailing `add` control on the `Workspaces` and `Archive` headers. */
export const FolderAddIcon = glyph(FolderPlus, 'FolderAddIcon');

/** The collapse caret on a section header, and on the archive disclosure. */
export const ChevronDownIcon = glyph(ChevronDown, 'ChevronDownIcon');

export const PlusLargeIcon = glyph(Plus, 'PlusLargeIcon');

export const RecenterIcon = glyph(Focus, 'RecenterIcon');

export const HelpIcon = glyph(CircleQuestionMark, 'HelpIcon');

/** The account menu's last row (ONL-2701). */
export const SignOutIcon = glyph(LogOut, 'SignOutIcon');

// The icon rail's two panel views (ONL-2563): raw, so the rail's items set their
// own size and state ink as the canvas toolbar's do.
/** The two the mock draws, by its own import names. */
export const GlyphFiles = raw(Files);
export const FileGlyph = glyph(Files, 'FileGlyph');
export const GlyphCode = raw(SquareCode);
/** The machine checklist's developer-tools row. `Code`, not `GlyphCode`: `SquareCode` frames the `</>` in the rounded square the helper row's terminal already uses (ONL-3111). */
export const CodeBracketsGlyph = raw(Code);

/** The collapsed inline chat's ball (ONL-2455): two sparkles, the prompt one press away. */
export const SparkleIcon = glyph(Sparkles, 'SparkleIcon');
export const WarningTriangleIcon = glyph(TriangleAlert, 'WarningTriangleIcon');
export const ExclamationCircleIcon = glyph(CircleAlert, 'ExclamationCircleIcon');
export const ConsoleIcon = glyph(Terminal, 'ConsoleIcon');
export const SubscriptionTickIcon = glyph(BadgeCheck, 'SubscriptionTickIcon');

// The Tips guide (ONL-2468): raw, so a row or a pill sets its own size.
export const GlyphTips = raw(Lightbulb);
export const GlyphTipsPrompts = raw(Sparkles);
export const GlyphTipsHotkeys = raw(Command);
export const GlyphOpenPrompt = raw(ArrowUpRight);
export const GlyphSearch = raw(Search);
export const GlyphTryPrompt = raw(ArrowRight);
export const GlyphBack = raw(ChevronLeft);
/** One drawing per hotkey row, chosen against the canvas's own tool glyphs where one exists. */
export const HOTKEY_GLYPHS = {
  openTips: raw(Lightbulb),
  hidePanels: raw(PanelLeft),
  switchTab: raw(PanelTop),
  select: raw(MousePointer2),
  pan: raw(Hand),
  addBrowser: raw(AppWindow),
  addText: raw(Type),
  addImage: raw(Images),
  design: raw(SquareMousePointer),
  preview: raw(Play),
  undo: raw(Undo2),
  redo: raw(Redo2),
  duplicate: raw(Copy),
  front: raw(BringToFront),
  back: raw(SendToBack),
  zoomIn: raw(ZoomIn),
  zoomOut: raw(ZoomOut),
  fit: raw(Maximize),
  selection: raw(Focus),
  actual: raw(Search),
  measure: raw(Ruler),
  scrollPage: raw(Mouse),
  saveCode: raw(SquareCode),
} as const;
