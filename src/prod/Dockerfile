# [Start builder]
FROM node:20-slim as builder 

# Create app directory
WORKDIR /usr/src/app

# Build arguments (passed at build time)
ARG GITHUB_TOKEN
ARG VERSION

# Copy package.json and package-lock.json first
COPY package*.json ./

# [START generate_npmrc_npm_install_and_delete_npmrc]
RUN npm config --location=project set @wmp-pmpi:registry=https://npm.pkg.github.com/ && \
    npm config --location=project set "//npm.pkg.github.com/:_authToken"=${GITHUB_TOKEN} && \
    npm install && \
    rm -fv .npmrc ~/.npmrc
# [END generate_npmrc_npm_install_and_delete_npmrc]

# Bundle app source
COPY . .

# (Optional) Install extra tools for audits/scans if needed
RUN apt-get update && \
    apt-get install -y jq && \
    rm -rf /var/lib/apt/lists/* && \
    bash /usr/src/app/src/prod/npmAudit.sh

# [Start server]
FROM node:20-slim

WORKDIR /usr/src/app

# Update and install only required runtime dependencies
RUN apt-get update && apt-get -qy upgrade -o Dpkg::Options::='--force-confnew' && \
    apt-get install -y ca-certificates jq bash && \
    apt-get clean && rm -rf /var/lib/apt/lists/*

# Copy built app from builder stage
COPY --from=builder /usr/src/app/ /usr/src/app

# Set node environment
ENV NODE_ENV=production

# Expose the port your app listens on
EXPOSE 8000

# Use entrypoint script if you have one
ENTRYPOINT ["bash", "/usr/src/app/src/prod/entrypoint.sh"]

# Or directly run the app
CMD ["node", "app.js"]
