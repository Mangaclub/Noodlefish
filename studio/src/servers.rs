//! Start und Stopp der beiden Python-Server.

use std::path::Path;
use std::process::Child;

use crate::config::{Config, Device, SttBackend};
use crate::probe;
use crate::runner;

pub struct Running {
    pub mt: Option<Child>,
    pub stt: Option<Child>,
}

fn gpu_available(venv: &Path) -> bool {
    if !venv.is_file() {
        return false;
    }
    let args = [
        "-c".to_string(),
        "import torch;print(1 if torch.cuda.is_available() else 0)".to_string(),
    ];
    runner::capture(venv.to_string_lossy().as_ref(), &args).as_deref() == Some("1")
}

/// Argumente fuer `mt_server.py`.
pub fn mt_args(model: &str, device: &str, dtype: &str) -> Vec<String> {
    vec![
        "mt_server.py".to_string(),
        "--model".to_string(),
        model.to_string(),
        "--device".to_string(),
        device.to_string(),
        "--dtype".to_string(),
        dtype.to_string(),
        "--port".to_string(),
        "8766".to_string(),
        "--beams".to_string(),
        "4".to_string(),
        "--batch-size".to_string(),
        "16".to_string(),
    ]
}

/// Argumente fuer `stt_server.py`, abhaengig vom Backend.
pub fn stt_args(config: &Config, gpu: bool) -> Vec<String> {
    let mut args = vec![
        "stt_server.py".to_string(),
        "--backend".to_string(),
        config.stt_backend.label().to_string(),
        "--port".to_string(),
        "8765".to_string(),
        "--silence-ms".to_string(),
        config.silence_ms.to_string(),
        "--partial-ms".to_string(),
        config.partial_ms.to_string(),
    ];
    if !config.language.trim().is_empty() {
        args.push("--language".to_string());
        args.push(config.language.trim().to_string());
    }

    let models_dir = std::path::PathBuf::from(&config.models_dir);
    match config.stt_backend {
        SttBackend::Whisper => {
            let local = models_dir.join("faster-whisper-large-v3-turbo");
            let model = if local.is_dir() {
                local.to_string_lossy().to_string()
            } else {
                "large-v3-turbo".to_string()
            };
            args.extend([
                "--model".to_string(),
                model,
                "--device".to_string(),
                if gpu { "cuda" } else { "cpu" }.to_string(),
                "--compute-type".to_string(),
                if gpu { "float16" } else { "int8" }.to_string(),
            ]);
        }
        SttBackend::Qwen3Asr => {
            let local = models_dir.join(probe::dir_name(&config.qwen_model));
            let model = if local.is_dir() {
                local.to_string_lossy().to_string()
            } else {
                config.qwen_model.clone()
            };
            args.extend([
                "--qwen-model".to_string(),
                model,
                "--qwen-engine".to_string(),
                "transformers".to_string(),
                "--qwen-device-map".to_string(),
                if gpu { "cuda:0" } else { "cpu" }.to_string(),
                "--qwen-dtype".to_string(),
                if gpu { "bfloat16" } else { "float32" }.to_string(),
            ]);
        }
        SttBackend::Nemotron => {
            args.extend([
                "--nemotron-url".to_string(),
                config.nemotron_url.clone(),
                "--nemotron-model".to_string(),
                "salm".to_string(),
            ]);
            if config.nemotron_speakers {
                args.push("--nemotron-speakers".to_string());
            }
        }
    }
    args
}

/// Startet Uebersetzung und/oder Untertitel. `translate`/`subtitles` schalten
/// die beiden Server einzeln ab.
pub fn start(
    root: &Path,
    config: &Config,
    translate: bool,
    subtitles: bool,
) -> Result<Running, String> {
    let server = root.join("server");
    let models_dir = std::path::PathBuf::from(&config.models_dir);
    let mt_python = probe::venv_python(&server.join(".venv"));
    let stt_venv = if config.stt_backend == SttBackend::Qwen3Asr {
        server.join(".venv-qwen")
    } else {
        server.join(".venv")
    };
    let stt_python = probe::venv_python(&stt_venv);

    let mut running = Running {
        mt: None,
        stt: None,
    };

    if translate {
        if !mt_python.is_file() {
            return Err("server/.venv fehlt – bitte zuerst installieren".to_string());
        }
        let local = models_dir.join(probe::dir_name(&config.mt_model));
        let model_arg = if local.is_dir() {
            local.to_string_lossy().to_string()
        } else {
            config.mt_model.clone()
        };
        let gpu = gpu_available(&mt_python) && config.device != Device::Cpu;
        let device = if gpu { "cuda" } else { "cpu" };
        let dtype = if gpu { "float16" } else { "float32" };

        let args = mt_args(&model_arg, device, dtype);
        let child = runner::spawn_detached(mt_python.to_string_lossy().as_ref(), &args, &server)
            .map_err(|err| format!("Übersetzungsserver: {err}"))?;
        running.mt = Some(child);
    }

    if subtitles {
        if !stt_python.is_file() {
            return Err(format!(
                "Python für '{}' fehlt – bitte zuerst installieren",
                config.stt_backend.label()
            ));
        }
        let gpu = gpu_available(&stt_python);
        let args = stt_args(config, gpu);
        let child = runner::spawn_detached(stt_python.to_string_lossy().as_ref(), &args, &server)
            .map_err(|err| format!("STT-Server: {err}"))?;
        running.stt = Some(child);
    }

    Ok(running)
}

fn kill_tree(child: &mut Child) {
    let pid = child.id();
    #[cfg(windows)]
    {
        // /T beendet auch die Kindprozesse des venv-Launchers.
        let _ = std::process::Command::new("taskkill")
            .args(["/PID", &pid.to_string(), "/T", "/F"])
            .output();
    }
    #[cfg(not(windows))]
    {
        let _ = std::process::Command::new("kill")
            .args(["-TERM", &pid.to_string()])
            .output();
    }
    let _ = child.kill();
    let _ = child.wait();
}

#[cfg(not(windows))]
fn sweep(pattern: &str) {
    let _ = std::process::Command::new("pkill")
        .args(["-TERM", "-f", pattern])
        .output();
}

pub fn stop(running: &mut Running) {
    if let Some(mut child) = running.mt.take() {
        kill_tree(&mut child);
    }
    if let Some(mut child) = running.stt.take() {
        kill_tree(&mut child);
    }
    // Unter Linux bleibt der venv-Startprozess sonst als Waise zurueck.
    #[cfg(not(windows))]
    {
        sweep("mt_server.py");
        sweep("stt_server.py");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn config() -> Config {
        Config {
            models_dir: "C:\\models".to_string(),
            ..Config::default()
        }
    }

    #[test]
    fn mt_args_use_port_and_device() {
        let args = mt_args("C:\\models\\nllb", "cuda", "float16");
        assert_eq!(args.first().map(String::as_str), Some("mt_server.py"));
        let joined = args.join(" ");
        assert!(joined.contains("--model C:\\models\\nllb"));
        assert!(joined.contains("--device cuda"));
        assert!(joined.contains("--dtype float16"));
        assert!(joined.contains("--port 8766"));
    }

    #[test]
    fn stt_args_qwen_use_local_model_and_gpu() {
        let mut cfg = config();
        cfg.qwen_model = "Qwen/Qwen3-ASR-1.7B".to_string();
        let args = stt_args(&cfg, true).join(" ");
        assert!(args.contains("--backend qwen3-asr"));
        assert!(args.contains("--qwen-device-map cuda:0"));
        assert!(args.contains("--qwen-dtype bfloat16"));
        assert!(args.contains("Qwen3-ASR-1.7B"));
    }

    #[test]
    fn stt_args_whisper_on_cpu_is_int8() {
        let mut cfg = config();
        cfg.stt_backend = SttBackend::Whisper;
        cfg.language = "ja".to_string();
        let args = stt_args(&cfg, false).join(" ");
        assert!(args.contains("--backend whisper"));
        assert!(args.contains("--compute-type int8"));
        assert!(args.contains("--language ja"));
    }

    #[test]
    fn stt_args_nemotron_keep_url_and_speakers() {
        let mut cfg = config();
        cfg.stt_backend = SttBackend::Nemotron;
        cfg.nemotron_speakers = true;
        let args = stt_args(&cfg, false).join(" ");
        assert!(args.contains("--nemotron-url http://127.0.0.1:8080"));
        assert!(args.contains("--nemotron-speakers"));
    }
}
