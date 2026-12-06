# LAB12: no external npm packages. Only app.js is needed.
FROM node:24-alpine
WORKDIR /app
COPY --chown=node:node app.js ./app.js
USER node
ARG IMAGE_TAG=local
ENV LAB_IMAGE_TAG=${IMAGE_TAG}
ENV PORT=8080
LABEL org.opencontainers.image.version=${IMAGE_TAG}
EXPOSE 8080
CMD ["node", "app.js"]
