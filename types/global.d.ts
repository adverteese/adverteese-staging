interface Deno {
  env: {
    get(key: string): string | undefined;
  };
}
