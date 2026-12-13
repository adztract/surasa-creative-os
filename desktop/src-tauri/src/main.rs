#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::AppHandle;
use tauri_plugin_opener::OpenerExt;
use url::Url;

const STUDIO_APP: &str = "https://aistudio.google.com/apps/937b3882-a69b-4bc5-9dfa-615d2093168f?showAssistant=true&showPreview=true";

fn deployment_url(value: &str) -> Result<Url, &'static str> {
    let url = Url::parse(value).map_err(|_| "Workspace address is invalid.")?;
    if url.scheme() != "https"
        || !url.username().is_empty()
        || url.password().is_some()
        || url.port().is_some()
        || url.fragment().is_some()
        || url.query().is_some()
    {
        return Err("A canonical HTTPS workspace address is required.");
    }
    let host = url.host_str().ok_or("Workspace address has no host.")?;
    if !host.ends_with(".run.app") && !host.ends_with(".ai.studio") {
        return Err("Workspace address must be a Cloud Run or AI Studio deployment.");
    }
    Ok(url)
}

fn workspace_url() -> Result<Url, &'static str> {
    match option_env!("SURASA_WORKSPACE_URL").filter(|value| !value.trim().is_empty()) {
        Some(value) => deployment_url(value.trim()),
        None => Url::parse(STUDIO_APP).map_err(|_| "The development preview address is invalid."),
    }
}

#[tauri::command]
fn open_workspace(app: AppHandle) -> Result<(), String> {
    let url = workspace_url()?;
    app.opener()
        .open_url(url.as_str(), None::<&str>)
        .map_err(|_| "The system browser could not be opened.".to_owned())
}

#[tauri::command]
fn workspace_mode() -> Result<&'static str, String> {
    let url = workspace_url()?;
    Ok(if url.host_str() == Some("aistudio.google.com") {
        "AI Studio preview"
    } else {
        "Private deployment"
    })
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![open_workspace, workspace_mode])
        .run(tauri::generate_context!())
        .expect("failed to launch Surasa Creative OS");
}

#[cfg(test)]
mod tests {
    use super::deployment_url;

    #[test]
    fn allows_canonical_https_deployments() {
        assert!(deployment_url("https://surasa-creative-os.example.run.app/").is_ok());
        assert!(deployment_url("https://surasa-creative-os.ai.studio/").is_ok());
    }

    #[test]
    fn rejects_untrusted_or_credential_bearing_urls() {
        for value in [
            "http://surasa.ai.studio/",
            "https://surasa.ai.studio.evil.example/",
            "https://user:password@surasa.ai.studio/",
            "https://surasa.ai.studio/?token=secret",
            "https://surasa.ai.studio/#token",
            "https://surasa.ai.studio:9999/",
            "file:///secret",
        ] {
            assert!(deployment_url(value).is_err(), "{value}");
        }
    }
}
