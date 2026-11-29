/// <reference types="vitest/config" />
import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  build: { target: "es2020" },
  test: {
    environment: "jsdom",
    include: ["tests/unit/**/*.test.ts"],
    passWithNoTests: true,
  },
});
