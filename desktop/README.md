# Surasa Creative OS desktop launcher

The Tauri launcher opens the shared workspace in the operating system's default browser so teammates can use Google sign-in and the existing workspace roles. It stores no workspace data or login credentials locally.

## Build

On macOS with the Xcode command-line tools or Windows with the Visual Studio C++ build tools and WebView2, install Rust stable and Node 24. From this directory, run:

```sh
npm ci
npm test
npm run icons
cargo test --manifest-path src-tauri/Cargo.toml
npm run tauri build
```

Set the build-time `SURASA_WORKSPACE_URL` environment variable to the canonical HTTPS Cloud Run or AI Studio deployment URL. The GitHub workflow reads it from the repository's Actions variables. A build without it opens the existing AI Studio preview and is suitable for workspace editors with access to that preview.

The GitHub Actions workflow provides private unsigned macOS Apple silicon and Windows x64 artifacts when its jobs complete. Signed distribution and automatic updates require the team's platform-signing credentials, update signing key, and a trusted HTTPS update service. Keep these credentials in the release system. For internal test updates, use the latest successful artifact from the repository's Actions page.

The launcher requires an internet connection and access to the shared web workspace.
