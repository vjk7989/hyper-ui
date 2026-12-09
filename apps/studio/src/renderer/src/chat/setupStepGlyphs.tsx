import type { SetupStepGlyphs } from '@studio/chat-ui';
import { Circle, CircleCheck, CircleX, LoaderCircle } from 'lucide-react';

export const SETUP_STEP_GLYPHS: SetupStepGlyphs = {
  pending: <Circle size={16} strokeWidth={1.5} />,
  running: <span className="setup-step-spin"><LoaderCircle size={16} strokeWidth={1.5} /></span>,
  done: <CircleCheck size={16} strokeWidth={1.5} />,
  failed: <CircleX size={16} strokeWidth={1.5} />,
};
