FROM node:24-trixie-slim

RUN mkdir -p /workspace /opt/agent-factory \
    && chmod 0755 /workspace /opt/agent-factory

COPY harness.mjs /opt/agent-factory/harness.mjs
RUN chmod 0444 /opt/agent-factory/harness.mjs

WORKDIR /workspace
CMD ["sleep", "infinity"]
