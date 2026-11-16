# Assimilis server image: the World, the Hermes agent (our eden-agent), and its tools. One image for the VPS and for
# Docker Desktop at home (plans/archive/2026-11-14-ASSIMILIS-FINAL-PLAN.md, step 3).
#
# It builds on the WebUI base image (webui/Dockerfile: Python, a safe SQLite, uv, the WebUI and its start-up
# script). docker-compose.assimilis.yml builds both, in order:
#   docker compose -f docker-compose.assimilis.yml up -d --build
FROM base

# Our Hermes agent. The WebUI start-up script installs its dependencies into the WebUI's environment on first run
# and finds it at /opt/hermes.
COPY --chown=root:root ["ElevEden Platform/eden-agent", "/opt/hermes"]

# The newest Assimilis World and WebUI code, and the Assimilis parts the agent's skills and tools use.
COPY --chown=root:root webui /apptoo
COPY --chown=root:root controlplane /opt/assimilis/controlplane
COPY --chown=root:root components/assimilis-engine /opt/assimilis/components/assimilis-engine

ENV HERMES_WEBUI_BOT_NAME=Assimilis \
    HERMES_WEBUI_STATE_DIR=/home/hermeswebui/.hermes/webui \
    HERMES_WEBUI_DEFAULT_WORKSPACE=/workspace \
    HERMES_WEBUI_AGENT_DIR=/opt/hermes \
    ASSIMILIS_HOME=/opt/assimilis

LABEL org.opencontainers.image.title="Assimilis" \
      org.opencontainers.image.description="Assimilis: the World, the Hermes agent and its tools in one image" \
      org.opencontainers.image.source="https://github.com/wearecyberrock/Elevedenbot"
