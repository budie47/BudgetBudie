# Running BudgetBudie on Proxmox

This guide runs BudgetBudie in an unprivileged LXC container with Docker inside, writes nightly backups to an SMB share, and adds a weekly Proxmox backup of the whole container.

The examples use container ID `551` and the share `//192.168.100.16/datastore/backup`. Replace them with your own.

## 1. Create the container

In the Proxmox web UI, create a CT:

| Setting | Value |
| --- | --- |
| Template | Ubuntu 24.04 or Debian 12 |
| Unprivileged | Yes |
| Cores | 2–4 |
| Memory | 3072 MB (4096 MB if you later use the larger receipt model) |
| Swap | 1024 MB |
| Disk | 20 GB |
| Network | Static IP on your LAN |

Docker needs two container features. On the Proxmox host:

```bash
pct set 551 -features nesting=1,keyctl=1
pct reboot 551
```

## 2. Install Docker inside the container

```bash
apt update
apt install -y docker.io docker-compose-v2 git
systemctl enable --now docker
docker run --rm hello-world
```

## 3. Install BudgetBudie

```bash
git clone https://github.com/budie47/BudgetBudie.git /opt/budgetbudie
cd /opt/budgetbudie
cp .env.example .env
nano .env    # set POSTGRES_PASSWORD; set BACKUP_PATH in step 4
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
```

Open `http://<container-ip>:3000` and complete the setup wizard.

Once images are published to GitHub, you can drop the `-f docker-compose.build.yml` part and use `docker compose pull && docker compose up -d` to update.

## 4. Nightly backups to an SMB share

Unprivileged containers can't mount network shares themselves, so the Proxmox host mounts the share and passes a folder into the container.

**On the Proxmox host**, save the share's login in a file only root can read. Type the real username and password yourself:

```bash
nano /root/.smb-budgetbudie
```

```
username=YOUR_SMB_USERNAME
password=YOUR_SMB_PASSWORD
```

```bash
chmod 600 /root/.smb-budgetbudie
mkdir -p /mnt/budgetbudie-backup
```

Add this line to `/etc/fstab`. `uid=100000` makes the files belong to root inside the unprivileged container, which is the user the backup job runs as:

```
//192.168.100.16/datastore/backup  /mnt/budgetbudie-backup  cifs  credentials=/root/.smb-budgetbudie,uid=100000,gid=100000,file_mode=0644,dir_mode=0755,iocharset=utf8,_netdev,nofail  0  0
```

Mount it and pass a subfolder into the container:

```bash
systemctl daemon-reload
mount /mnt/budgetbudie-backup
mkdir -p /mnt/budgetbudie-backup/budgetbudie
pct set 551 -mp0 /mnt/budgetbudie-backup/budgetbudie,mp=/mnt/backup-share
pct reboot 551
```

**Inside the container**, point BudgetBudie at it. In `/opt/budgetbudie/.env`:

```
BACKUP_PATH=/mnt/backup-share
```

Then restart and run a first backup:

```bash
cd /opt/budgetbudie
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d
docker compose exec backup backup-now
```

You should see `budgetbudie-…dump` files in `backup/budgetbudie/database/` on the share, and the time of the last backup under **Settings → Backups** in the app.

## 5. Weekly Proxmox backup of the whole container

This lets you restore the entire setup in one step.

1. **Datacenter → Storage → Add → SMB/CIFS**
   - ID: `backup-share`
   - Server: `192.168.100.16`, Share: `datastore`, Subdirectory: `/backup/proxmox`
   - Content: `VZDump backup file`
2. **Datacenter → Backup → Add**
   - Storage: `backup-share`
   - Schedule: weekly, for example `sun 02:00`
   - Selection: CT 551
   - Mode: Snapshot
   - Retention: keep last 4

The bind-mounted backup folder isn't included in these backups, so backups don't end up inside backups.

## Living alongside Jellyfin

BudgetBudie doesn't need the GPU. If Jellyfin uses the iGPU, leave it there. To give Jellyfin priority on a busy CPU, lower BudgetBudie's CPU units under **CT 551 → Resources → Cores → CPU units** (for example 512).
