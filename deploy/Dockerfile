# The website edition with optional accounts. Build from the repository root:
#   docker build -f deploy/Dockerfile -t mathtutor .
FROM node:24-slim AS pages
WORKDIR /src
COPY backend/mathcore backend/mathcore
COPY frontend frontend
WORKDIR /src/frontend
RUN npm ci && npm run build

FROM python:3.12-slim
WORKDIR /app
COPY backend/requirements.txt backend/
RUN pip install --no-cache-dir -r backend/requirements.txt && useradd --create-home app && mkdir /data && chown app /data
COPY backend backend
COPY --from=pages /src/frontend/dist frontend/dist
USER app
ENV MATHTUTOR_EDITION=hosted MATHTUTOR_DATA=/data
VOLUME /data
EXPOSE 8080
CMD ["python", "backend/main.py"]
