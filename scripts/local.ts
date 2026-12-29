// Bun loads .env.local for program entrypoints. Pass that environment to Go.
const command = process.argv[2];
if (command !== "local" && command !== "record") throw Error("Unknown command");
const child = Bun.spawn(["go", "run", "./cmd/" + command], {
  stdin: "inherit",
  stdout: "inherit",
  stderr: "inherit",
  env: process.env,
});
process.exit(await child.exited);
