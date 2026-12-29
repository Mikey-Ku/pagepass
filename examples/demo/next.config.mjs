/** @type {import('next').NextConfig} */
export default {
  // Next can write an AGENTS.md into the project on `next dev`; the demo keeps its folder as committed.
  agentRules: false,
  experimental: { agentUpgrade: false },
};
