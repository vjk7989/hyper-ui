import { registerIcons, type IconRegistry } from '@astryxdesign/core/Icon';
import { ArrowDown, ArrowUp, Calendar, Check, CheckCheck, ChevronDown, ChevronLeft, ChevronRight, ChevronsUpDown, CircleCheck, CircleX, Clock, Columns3, Copy, Ellipsis, EyeOff, Funnel, Info, Menu, Mic, Search, Square, SquareArrowOutUpRight, TriangleAlert, Wrench, X } from 'lucide-react';

// Elements sized `1em`, not components: string-mode `Icon` passes the node no props, so a bare icon draws 24px in a 16px box.
const studioIcons: IconRegistry = {
  arrowDown: <ArrowDown size="1em" strokeWidth={1.5} />,
  arrowUp: <ArrowUp size="1em" strokeWidth={1.5} />,
  arrowsUpDown: <ChevronsUpDown size="1em" strokeWidth={1.5} />,
  calendar: <Calendar size="1em" strokeWidth={1.5} />,
  check: <Check size="1em" strokeWidth={1.5} />,
  checkDouble: <CheckCheck size="1em" strokeWidth={1.5} />,
  chevronDown: <ChevronDown size="1em" strokeWidth={1.5} />,
  chevronLeft: <ChevronLeft size="1em" strokeWidth={1.5} />,
  chevronRight: <ChevronRight size="1em" strokeWidth={1.5} />,
  clock: <Clock size="1em" strokeWidth={1.5} />,
  close: <X size="1em" strokeWidth={1.5} />,
  copy: <Copy size="1em" strokeWidth={1.5} />,
  error: <CircleX size="1em" strokeWidth={1.5} />,
  externalLink: <SquareArrowOutUpRight size="1em" strokeWidth={1.5} />,
  eyeSlash: <EyeOff size="1em" strokeWidth={1.5} />,
  funnel: <Funnel size="1em" strokeWidth={1.5} />,
  info: <Info size="1em" strokeWidth={1.5} />,
  menu: <Menu size="1em" strokeWidth={1.5} />,
  microphone: <Mic size="1em" strokeWidth={1.5} />,
  moreHorizontal: <Ellipsis size="1em" strokeWidth={1.5} />,
  search: <Search size="1em" strokeWidth={1.5} />,
  stop: <Square size="1em" strokeWidth={1.5} />,
  success: <CircleCheck size="1em" strokeWidth={1.5} />,
  viewColumns: <Columns3 size="1em" strokeWidth={1.5} />,
  warning: <TriangleAlert size="1em" strokeWidth={1.5} />,
  wrench: <Wrench size="1em" strokeWidth={1.5} />,
};

export function registerStudioIcons(): void {
  registerIcons(studioIcons);
}
