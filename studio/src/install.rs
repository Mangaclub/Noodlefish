//! Installation: virtuelle Umgebungen, Pakete und Modellgewichte.
//!
//! Bewusst dieselbe Reihenfolge wie in `install-models.ps1`, damit beide Wege
//! dieselben Ordner erzeugen.

use std::path::Path;
use std::sync::mpsc::Sender;

use crate::config::{Config, Device};
use crate::probe::{self, Gpu, Python};
use crate::runner::{self, Line};

/// Was geladen werden soll. `None` = wird uebersprungen.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Plan {
    pub text: Option<String>,
    pub qwen: Option<String>,
    /// faster-whisper-Modellname, z. B. `large-v3-turbo`.
    pub whisper: Option<String>,
}

impl Plan {
    pub fn summary(&self) -> String {
        let text = self
            .text
            .as_deref()
            .map(probe::dir_name)
            .unwrap_or_else(|| "keins".to_string());
        let speech = if let Some(repo) = &self.qwen {
            probe::dir_name(repo)
        } else if let Some(model) = &self.whisper {
            format!("faster-whisper {model}")
        } else {
            "keins".to_string()
        };
        format!("Text={text}, Sprache={speech}")
    }

    pub fn needs_qwen(&self) -> bool {
        self.qwen.is_some()
    }
}

/// PyTorch-Index passend zu Geraet und Hardware.
pub fn torch_index(device: Device, gpu: &Gpu) -> String {
    match device {
        Device::Cpu => "https://download.pytorch.org/whl/cpu".to_string(),
        Device::Cuda => "https://download.pytorch.org/whl/cu126".to_string(),
        Device::Auto => {
            if gpu.rocm && !cfg!(windows) {
                "https://download.pytorch.org/whl/rocm7.0".to_string()
            } else if gpu.has_nvidia() {
                "https://download.pytorch.org/whl/cu126".to_string()
            } else {
                "https://download.pytorch.org/whl/cpu".to_string()
            }
        }
    }
}

fn pip(python: &Path, args: &[&str], tx: &Sender<Line>) -> Result<(), String> {
    let mut full: Vec<String> = vec!["-m".to_string(), "pip".to_string()];
    full.extend(args.iter().map(|arg| arg.to_string()));
    runner::run_streamed(python.to_string_lossy().as_ref(), &full, None, tx)
}

fn ensure_venv(python: &Python, dir: &Path, tx: &Sender<Line>) -> Result<std::path::PathBuf, String> {
    let target = probe::venv_python(dir);
    if target.is_file() {
        runner::send(tx, format!("vorhanden: {}", dir.display()));
        return Ok(target);
    }
    runner::send(tx, format!("lege an: {}", dir.display()));
    let mut args = python.prefix.clone();
    args.extend([
        "-m".to_string(),
        "venv".to_string(),
        dir.to_string_lossy().to_string(),
    ]);
    runner::run_streamed(&python.program, &args, None, tx)?;
    if !target.is_file() {
        return Err(format!("venv wurde nicht erstellt: {}", dir.display()));
    }
    Ok(target)
}

/// Fuehrt die komplette Installation aus. `deps = false` laedt nur Modelle.
pub fn install(
    root: &Path,
    config: &Config,
    plan: &Plan,
    deps: bool,
    python: &Python,
    gpu: &Gpu,
    tx: &Sender<Line>,
) -> Result<(), String> {
    let server = root.join("server");
    let models_dir = std::path::PathBuf::from(&config.models_dir);
    std::fs::create_dir_all(&models_dir)
        .map_err(|err| format!("Modellordner nicht anlegbar: {err}"))?;

    let index = torch_index(config.device, gpu);
    let mut venv_mt = probe::venv_python(&server.join(".venv"));
    let mut venv_qwen = probe::venv_python(&server.join(".venv-qwen"));

    if deps {
        runner::send(tx, "== Umgebung 1/2: Uebersetzung (server/.venv)");
        venv_mt = ensure_venv(python, &server.join(".venv"), tx)?;
        pip(&venv_mt, &["install", "--upgrade", "pip", "--quiet"], tx)?;
        runner::send(tx, format!("PyTorch ({index})"));
        pip(&venv_mt, &["install", "torch", "--index-url", &index], tx)?;
        let req = server.join("requirements.txt").to_string_lossy().to_string();
        pip(&venv_mt, &["install", "-r", &req], tx)?;
        let req_mt = server
            .join("requirements-mt.txt")
            .to_string_lossy()
            .to_string();
        pip(&venv_mt, &["install", "-r", &req_mt], tx)?;
        runner::send(tx, "Pakete installiert");

        if plan.needs_qwen() {
            runner::send(tx, "== Umgebung 2/2: Qwen3-ASR (server/.venv-qwen)");
            venv_qwen = ensure_venv(python, &server.join(".venv-qwen"), tx)?;
            pip(&venv_qwen, &["install", "--upgrade", "pip", "--quiet"], tx)?;
            pip(&venv_qwen, &["install", "torch", "--index-url", &index], tx)?;
            pip(&venv_qwen, &["install", "-U", "qwen-asr", "--quiet"], tx)?;
            runner::send(tx, "Pakete installiert");
        }
    }

    let downloader = server.join("download_models.py").to_string_lossy().to_string();
    let models_arg = models_dir.to_string_lossy().to_string();

    if let Some(repo) = &plan.text {
        runner::send(tx, format!("== Modell: {} (Text zu Text)", probe::dir_name(repo)));
        runner::run_streamed(
            venv_mt.to_string_lossy().as_ref(),
            &[
                downloader.clone(),
                "--nllb".to_string(),
                "--nllb-repo".to_string(),
                repo.clone(),
                "--models-dir".to_string(),
                models_arg.clone(),
            ],
            Some(&server),
            tx,
        )?;
    }

    if let Some(repo) = &plan.qwen {
        runner::send(tx, format!("== Modell: {} (Spracherkennung)", probe::dir_name(repo)));
        runner::run_streamed(
            venv_qwen.to_string_lossy().as_ref(),
            &[
                downloader.clone(),
                "--qwen".to_string(),
                "--qwen-repo".to_string(),
                repo.clone(),
                "--models-dir".to_string(),
                models_arg.clone(),
            ],
            Some(&server),
            tx,
        )?;
    }

    if let Some(model) = &plan.whisper {
        runner::send(tx, format!("== Modell: faster-whisper {model}"));
        runner::run_streamed(
            venv_mt.to_string_lossy().as_ref(),
            &[
                downloader,
                "--whisper".to_string(),
                "--whisper-model".to_string(),
                model.clone(),
                "--models-dir".to_string(),
                models_arg,
            ],
            Some(&server),
            tx,
        )?;
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn torch_index_follows_device() {
        let nvidia = Gpu {
            vendor: "nvidia".to_string(),
            ..Gpu::default()
        };
        assert_eq!(
            torch_index(Device::Cpu, &nvidia),
            "https://download.pytorch.org/whl/cpu"
        );
        assert_eq!(
            torch_index(Device::Auto, &nvidia),
            "https://download.pytorch.org/whl/cu126"
        );
        assert_eq!(
            torch_index(Device::Auto, &Gpu::default()),
            "https://download.pytorch.org/whl/cpu"
        );
    }

    #[test]
    fn plan_summary_is_readable() {
        let plan = Plan {
            text: Some("facebook/nllb-200-distilled-600M".to_string()),
            qwen: None,
            whisper: Some("large-v3-turbo".to_string()),
        };
        assert_eq!(
            plan.summary(),
            "Text=nllb-200-distilled-600M, Sprache=faster-whisper large-v3-turbo"
        );
    }
}
