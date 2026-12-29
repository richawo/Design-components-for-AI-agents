// The publication build runs each check once, then says which have passed so the
// steps it starts next don't run them again. Nothing else sets this.
export const PASSED_CHECKS = "DFA_PASSED_CHECKS";
export const checkPassed = (id, env = process.env) => (env[PASSED_CHECKS] ?? "").split(",").includes(id);
