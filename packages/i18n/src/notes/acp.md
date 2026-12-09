# acp

- From `acp.error.*`: A line in the chat when a coding agent that is not Claude or ChatGPT cannot run. "The coding agent" names whichever command-line agent the person picked, such as Gemini or OpenCode, so do not name a product. Keep the same word for the agent as elsewhere in the interface.
- From `acp.error.stopped.*`: Says why the agent's turn ended early. A turn ended by a limit is interrupted, never stopped; a refusal is the agent's own choice.
- From `acp.session.reset`: A divider line in the chat where the agent's memory ends: the messages above stay visible, but a new session cannot recall them. Nothing failed.
