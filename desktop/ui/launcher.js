const button = document.querySelector("#open-workspace");
const statusMessage = document.querySelector("#workspace-status");
const invoke = window.__TAURI__?.core.invoke;

function showFailure(error) {
  statusMessage.textContent =
    typeof error === "string" ? error : "Unable to open the workspace. Try again.";
}

async function initialize() {
  if (!invoke) {
    statusMessage.textContent = "Open the installed desktop launcher to continue.";
    return;
  }

  try {
    statusMessage.textContent = await invoke("workspace_mode");
    button.disabled = false;
  } catch (error) {
    showFailure(error);
  }
}

button.addEventListener("click", async () => {
  button.disabled = true;
  try {
    await invoke("open_workspace");
    statusMessage.textContent = "Workspace opened in your browser.";
  } catch (error) {
    showFailure(error);
  } finally {
    button.disabled = false;
  }
});

void initialize();
