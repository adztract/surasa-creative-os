# Surasa Creative OS deployment

## Container preview

The project `Dockerfile` uses the committed Bun lockfile for dependency resolution and starts the compiled web app and Express API as a non-root user. The runtime listens on `PORT` (default 8080 in the image). Send environment configuration from your approved secret store when running the container. The runtime requires the configured Firebase project and database and the API features require `GEMINI_API_KEY`.

For a container smoke test:

```sh
docker build -t surasa-creative-os .
docker run --rm -p 8080:8080 surasa-creative-os
curl --fail http://localhost:8080/api/health
```

Verify that `/api/workspace/session` rejects unauthenticated requests and authenticate with the authorized owner account to verify the existing workspace. Use the isolated demo sandbox for test writes.

## Private cloud rollout

Use an organization-approved Cloud Run service and private access mechanism. Restrict invitations to authorized team accounts and keep the existing Firebase rules and app-level role checks active. Configure the production origin as an authorized Firebase Authentication domain and point the desktop build variable at that URL after verifying it. Verify owner, editor, viewer, revoked, and signed-out access before sharing the URL. For billing, service IAM and DNS changes, use the project's deployment account and approval process.

The current AI Studio preview and its Firebase data remain the starting point for this release. The container configuration does not create or publish a Cloud Run service.

## Backups and releases

The owner-facing JSON backup in Settings covers project data migrated by the existing import tool. It does not provide a full database recovery point for all tasks, notifications, operational or production data.

For complete disaster recovery, use managed Firestore exports/backups within an approved billing-enabled Google Cloud project. Set an organization-approved storage location, IAM and retention, and test restoration on an isolated database. Reference the [Firebase export/import guide](https://firebase.google.com/docs/firestore/manage-data/export-import).

Use the private repository's desktop build artifacts for internal packaging tests. See the [desktop launcher guide](../desktop/README.md) for signing and updates. Test installers on supported real devices before distributing a signed release.
