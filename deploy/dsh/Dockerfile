# The DeepSeek Harness, as a long-running service.
#
# This is a SERVER, not a function. It holds the WebSocket that carries every
# streamed token to the browser, keeps agent sessions alive across a turn, and
# spawns real pseudo-terminals. None of that survives a platform that kills the
# process when the response is sent, which is why it is here and not on Vercel.
FROM node:22-slim

# git: the Code app clones repositories.
# ca-certificates: model providers are all HTTPS.
# procps: the harness scripts identify their own process by name.
RUN apt-get update && apt-get install -y --no-install-recommends \
      git ca-certificates procps \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /srv

# The plugins are the product; dsh without them is an empty desktop.
COPY plugins/       ./plugins/
COPY web-os/        ./web-os/
COPY package.json   ./
COPY harness/       ./harness/

# Pinned rather than `latest`: a harness that silently changes version between
# deploys changes the seam contract every plugin is written against.
ENV DSH_VERSION=latest
RUN npm i -g "@deepseek-ai/dsh@${DSH_VERSION}"

# The platform tells us the port; dsh must not assume 3081 in a container.
ENV PORT=3081
EXPOSE 3081

# exec form, so dsh is PID 1 and receives SIGTERM directly. Wrapped in a shell
# it would be the shell that gets the signal, and the platform would wait out
# its grace period before killing the container on every deploy.
CMD ["sh", "-c", "exec dsh web --port ${PORT}"]
