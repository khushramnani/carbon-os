import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "carbon-os",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-12-06",
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      JOBS: bindings.queue({ name: "carbonos-jobs" }),
      FILES: bindings.r2({ name: "carbonos-files" }),
      SPIKE_TOKEN: bindings.secret(), // set only to exercise the spike routes; unset = routes answer 404
    },
  }),
});
