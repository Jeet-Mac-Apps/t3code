import * as Schema from "effect/Schema";

export const ClaudeToolGroup = Schema.Literals(["connector", "server", "plugin", "skill"]);
export type ClaudeToolGroup = typeof ClaudeToolGroup.Type;

export const ClaudeTool = Schema.Struct({
  group: ClaudeToolGroup,
  key: Schema.String,
  name: Schema.String,
  /** Added to every new chat while on. Null when it has never been seen. */
  tokens: Schema.NullOr(Schema.Number),
  /** Added on top when it is used. */
  used: Schema.NullOr(Schema.Number),
  on: Schema.Boolean,
});
export type ClaudeTool = typeof ClaudeTool.Type;

export const ClaudeTools = Schema.Struct({ tools: Schema.Array(ClaudeTool) });
export type ClaudeTools = typeof ClaudeTools.Type;

export const ClaudeToolSwitch = Schema.Struct({
  group: ClaudeToolGroup,
  key: Schema.String,
  on: Schema.Boolean,
});
export type ClaudeToolSwitch = typeof ClaudeToolSwitch.Type;

export class ClaudeToolsError extends Schema.TaggedError<ClaudeToolsError>()("ClaudeToolsError", {
  cause: Schema.Defect(),
}) {
  override get message(): string {
    return "Claude's settings could not be read or changed.";
  }
}
