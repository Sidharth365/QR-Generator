import { createApp, type FileStore, type StoredFile } from "../src/server/app";

type Env = {
  FILES: R2Bucket;
  ASSETS: Fetcher;
};

function r2Store(bucket: R2Bucket): FileStore {
  return {
    async put(key, body, meta) {
      await bucket.put(key, body, {
        httpMetadata: { contentType: meta.type },
        customMetadata: { name: meta.name, type: meta.type },
      });
    },
    async get(key): Promise<StoredFile | null> {
      const object = await bucket.get(key);
      if (!object) return null;
      const custom = object.customMetadata ?? {};
      return {
        body: await object.arrayBuffer(),
        name: custom.name ?? "download",
        type: custom.type ?? object.httpMetadata?.contentType ?? "application/octet-stream",
        size: object.size,
      };
    },
  };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const app = createApp({
      store: r2Store(env.FILES),
      assets: (req) => env.ASSETS.fetch(req),
    });
    return app.fetch(request, env);
  },
};
