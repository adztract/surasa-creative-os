fn main() {
    println!("cargo:rerun-if-env-changed=SURASA_WORKSPACE_URL");
    tauri_build::build()
}
