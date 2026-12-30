// Thrown by a tool that runs itself (`run` in lib/integration-rules.ts) when it
// stopped before the app was asked to change anything, so trying again is
// safe. The message is for the agent. In a file of its own because the rules
// that throw it are imported by the engine that runs them.
export class NotSent extends Error {}
