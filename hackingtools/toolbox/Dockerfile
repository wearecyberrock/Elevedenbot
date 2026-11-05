FROM ubuntu@sha256:fe81560990fae86dc4743202b2cb4d3df98d0bcf949173cecef15ce1127ef852
LABEL org.opencontainers.image.title="Assimilis HackingTool workspace" \
      org.opencontainers.image.description="Dedicated owner-operated toolbox; no owner-host credentials or devices"
ENV DEBIAN_FRONTEND=noninteractive LANG=C.UTF-8 TERM=xterm-256color
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates python3 python3-venv python3-pip git curl wget \
    build-essential pkg-config unzip jq less nano procps iproute2 iputils-ping \
    sudo tmux && rm -rf /var/lib/apt/lists/*
COPY toolbox/runtime-pins.txt /opt/toolbox/runtime-pins.txt
RUN python3 -m venv /opt/toolbox/venv && \
    /opt/toolbox/venv/bin/python -m pip install --only-binary=:all: --no-cache-dir \
      setuptools==80.9.0 -r /opt/toolbox/runtime-pins.txt
COPY vendor/hackingtool /opt/hackingtool-src
RUN /opt/toolbox/venv/bin/python -m pip install --no-deps --no-build-isolation /opt/hackingtool-src
COPY toolbox/entry.py /opt/toolbox/entry.py
COPY toolbox/catalog.json /opt/toolbox/catalog.json
COPY toolbox/inventory.py /opt/toolbox/inventory.py
COPY --chmod=755 toolbox/batch.py /usr/local/bin/toolbox-batch
RUN mkdir -p /workspace /opt/hackingtools && \
    printf '#!/bin/sh\nexec /opt/toolbox/venv/bin/python /opt/toolbox/entry.py "$@"\n' >/usr/local/bin/toolbox-ui && \
    chmod 755 /usr/local/bin/toolbox-ui
ENV PATH=/opt/toolbox/venv/bin:/root/.local/bin:/root/go/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
WORKDIR /workspace
CMD ["sleep", "infinity"]
