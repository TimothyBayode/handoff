export function handoffSetting(name, env = process.env) {
  return env[`HANDOFF_${name}`] ?? env[`RELAY_${name}`];
}
