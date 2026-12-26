# Deploy VoxAI on one Ubuntu EC2 server

This is a manual deployment for one Mumbai-region EC2 instance. It does not access AWS.

## Recommended starting size

Use Ubuntu 24.04 LTS on a `t3.medium` (2 vCPU, 4 GiB RAM) with a 40 GiB gp3 root disk. Add 2 GiB swap with `sudo fallocate -l 2G /swapfile`, `sudo chmod 600 /swapfile`, `sudo mkswap /swapfile`, and `sudo swapon /swapfile`; add `/swapfile none swap sw 0 0` to `/etc/fstab`.

## Security group and DNS

Allow inbound TCP 80 and 443 from anywhere. Allow TCP 22 only from your fixed public IP as `/32`. Do not expose 3000, 5432, or 6379. Create an `A` record for `voice.asmiit.in` pointing to the EC2 public IPv4 address.

## Install and start

Install Docker and the Compose plugin, clone the repository, then run:

`cp .env.production.example .env.production`

Edit `.env.production` with real secrets, then run:

`docker compose -f docker-compose.prod.yml up -d --build`

The app runs `npx prisma migrate deploy` before starting. Never use `prisma migrate reset`, `prisma migrate dev`, or `prisma db push` on the server.

## Logs and health

Use `docker compose -f docker-compose.prod.yml ps`, `docker compose -f docker-compose.prod.yml logs -f app`, `docker compose -f docker-compose.prod.yml logs -f caddy`, and `curl -fsS https://voice.asmiit.in/health`.

## Backup

Store encrypted PostgreSQL logical backups outside the instance. Example: `docker compose -f docker-compose.prod.yml exec -T postgres pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB" | gzip > backup-$(date +%F).sql.gz`. Test restoration separately. Never commit `.env.production` or backup files.

## Stop and update

Use `docker compose -f docker-compose.prod.yml down` to stop and `docker compose -f docker-compose.prod.yml up -d --build` to start an update. Named volumes remain. Do not use `--volumes` unless you intentionally want to delete persistent data.
