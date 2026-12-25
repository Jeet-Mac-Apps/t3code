import { WS_METHODS } from "@t3tools/contracts/rpc";
import {
  createEnvironmentRpcCommand,
  createEnvironmentRpcQueryAtomFamily,
} from "@t3tools/client-runtime/state/runtime";

import { connectionAtomRuntime } from "../connection/runtime";

export const agentSessionScan = createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
  label: "environment-data:agent-sessions:scan",
  tag: WS_METHODS.agentSessionsScan,
  staleTimeMs: 30_000,
  idleTtlMs: 5 * 60_000,
});

export const agentSessionImport = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:agent-sessions:import",
  tag: WS_METHODS.agentSessionsImport,
});

export const claudeDesktopSidebar = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:agent-sessions:desktop-sidebar",
  tag: WS_METHODS.agentSessionsDesktopSidebar,
});

export const agentSessionScanNow = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:agent-sessions:scan-now",
  tag: WS_METHODS.agentSessionsScan,
});

export const claudeCloudEnvironments = createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
  label: "environment-data:agent-sessions:cloud-environments",
  tag: WS_METHODS.agentSessionsCloudEnvironments,
  staleTimeMs: 5 * 60_000,
  idleTtlMs: 30 * 60_000,
});
