export function startBuildBrief(): string {
  return [
    'I want to build a working app from the designs on this canvas. Work in this order.',
    '1. Study the canvas first: list_pages, list_frames, then read_frame or capture_frame for each ' +
      'frame, and look at any artifacts and sketches. Summarize in a few lines what the app is for. ' +
      'If the canvas has nothing to build from, ask me what the app should do instead of guessing.',
    '2. Before you write any code, ask me which tech stack to use. Recommend one, with a one-line ' +
      'reason tied to this use case, and offer 2-3 alternatives. Use your question tool if you have ' +
      'one (AskUserQuestion, request-user-input). Otherwise ask in chat and end your turn so I can ' +
      'answer. Do not build until I confirm.',
    '3. After I confirm, build the app in a new subfolder of the project, app/ by default or a name ' +
      'I give. Match the designs faithfully: layout, copy, colors, spacing, and every page or state shown.',
    '4. Install the dependencies and run the build or typecheck. Start the dev server and report it ' +
      'with server_running, then show it on the canvas with a frame beside the designs. Fix errors ' +
      'until it runs.',
    '5. Finish with a short summary: the stack, how to run it, and what is left.',
  ].join('\n');
}
