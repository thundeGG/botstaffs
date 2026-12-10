module.exports = {
  apps: [
    {
      name: "botstaff",
      cwd: __dirname,
      script: "npm",
      args: "run start -- -p 3000",
      env: { NODE_ENV: "production" },
      max_memory_restart: "512M",
      time: true,
    },
  ],
};