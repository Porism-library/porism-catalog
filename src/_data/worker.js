import { WORKER, workerTag } from "../../scripts/worker-release.mjs";

export default () => ({ repo: WORKER, tag: workerTag() });
