//! Systemcheck: Python, GPU, virtuelle Umgebungen, Modelle, Ports.

use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::time::Duration;

use crate::runner;

/// Wie ein Python-Interpreter aufgerufen wird (`py -3`, `python3`, `python`).
#[derive(Debug, Clone)]
pub struct Python {
    pub program: String,
    pub prefix: Vec<String>,
    pub version: String,
}

impl Python {
    pub fn command_line(&self) -> String {
        if self.prefix.is_empty() {
            self.program.clone()
        } else {
            format!("{} {}", self.program, self.prefix.join(" "))
        }
    }
}

#[derive(Debug, Clone, Default)]
pub struct Gpu {
    pub vendor: String,
    pub name: String,
    pub memory_mb: u64,
    /// Auf Linux/macOS ist `rocm-smi` vorhanden -> ROCm-Torch moeglich.
    pub rocm: bool,
}

impl Gpu {
    pub fn label(&self) -> String {
        if self.vendor.is_empty() {
            return "keine GPU erkannt".to_string();
        }
        let vendor_in_name = self.name.to_lowercase().contains(&self.vendor.to_lowercase());
        let base = if vendor_in_name {
            self.name.clone()
        } else {
            format!("{} {}", self.vendor, self.name)
        };
        if self.memory_mb > 0 {
            format!("{base} ({:.1} GB)", self.memory_mb as f64 / 1024.0)
        } else {
            base
        }
    }

    pub fn has_nvidia(&self) -> bool {
        self.vendor.eq_ignore_ascii_case("nvidia")
    }
}

#[derive(Debug, Clone, Default)]
pub struct Venv {
    pub python: Option<PathBuf>,
    pub version: String,
    pub torch: String,
    pub torch_cuda: bool,
}

#[derive(Debug, Clone, Default)]
pub struct Models {
    pub text: bool,
    pub qwen: bool,
    pub whisper: bool,
}

#[derive(Debug, Clone, Default)]
pub struct Status {
    pub python: Option<Python>,
    pub gpu: Gpu,
    pub venv_mt: Venv,
    pub venv_qwen: Venv,
    pub models: Models,
    pub port_mt: bool,
    pub port_stt: bool,
    pub health_mt: Option<String>,
    pub health_stt: Option<String>,
}

pub fn venv_python(venv_dir: &Path) -> PathBuf {
    if cfg!(windows) {
        venv_dir.join("Scripts").join("python.exe")
    } else {
        venv_dir.join("bin").join("python")
    }
}

pub fn find_python() -> Option<Python> {
    let candidates: [(&str, Vec<String>); 3] = [
        ("py", vec!["-3".to_string()]),
        ("python3", Vec::new()),
        ("python", Vec::new()),
    ];

    for (program, prefix) in candidates {
        let mut args = prefix.clone();
        args.extend(["-c".to_string(), "import sys;print(sys.version.split()[0])".to_string()]);
        if let Some(version) = runner::capture(program, &args) {
            if version.starts_with('3') {
                return Some(Python {
                    program: program.to_string(),
                    prefix,
                    version,
                });
            }
        }
    }
    None
}

pub fn detect_gpu() -> Gpu {
    let args = [
        "--query-gpu=name,memory.total".to_string(),
        "--format=csv,noheader,nounits".to_string(),
    ];
    if let Some(out) = runner::capture("nvidia-smi", &args) {
        let first = out.lines().next().unwrap_or("").to_string();
        let mut parts = first.split(',').map(|part| part.trim().to_string());
        let name = parts.next().unwrap_or_default();
        let memory_mb = parts
            .next()
            .and_then(|value| value.parse::<f64>().ok())
            .unwrap_or(0.0) as u64;
        if !name.is_empty() {
            return Gpu {
                vendor: "nvidia".to_string(),
                name,
                memory_mb,
                rocm: false,
            };
        }
    }

    let rocm = runner::capture("rocm-smi", &["--showid".to_string()]).is_some();
    if rocm {
        return Gpu {
            vendor: "amd".to_string(),
            name: "ROCm-Geraet".to_string(),
            memory_mb: 0,
            rocm: true,
        };
    }

    Gpu::default()
}

pub fn inspect_venv(venv_dir: &Path) -> Venv {
    let python = venv_python(venv_dir);
    if !python.is_file() {
        return Venv::default();
    }
    let mut venv = Venv {
        python: Some(python.clone()),
        ..Venv::default()
    };
    let script = "import sys;print(sys.version.split()[0]);\
                  import importlib.util as u;\
                  m=u.find_spec('torch');\
                  print('' if m is None else __import__('torch').__version__);\
                  print('1' if m is not None and __import__('torch').cuda.is_available() else '0')";
    let args = ["-c".to_string(), script.to_string()];
    if let Some(out) = runner::capture(python.to_string_lossy().as_ref(), &args) {
        let mut lines = out.lines();
        venv.version = lines.next().unwrap_or("").to_string();
        venv.torch = lines.next().unwrap_or("").to_string();
        venv.torch_cuda = lines.next().unwrap_or("") == "1";
    }
    venv
}

pub fn dir_name(repo: &str) -> String {
    let trimmed = repo.trim().trim_end_matches(['/', '\\']);
    let last = trimmed
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or(trimmed)
        .to_string();
    if last.is_empty() {
        "model".to_string()
    } else {
        last
    }
}

pub fn has_model(models_dir: &Path, folder: &str) -> bool {
    let dir = models_dir.join(folder);
    dir.join("config.json").is_file()
        || dir.join("model.bin").is_file()
        || dir.join("model.safetensors").is_file()
}

pub fn inspect_models(models_dir: &Path, config: &crate::config::Config) -> Models {
    Models {
        text: has_model(models_dir, &dir_name(&config.mt_model)),
        qwen: has_model(models_dir, &dir_name(&config.qwen_model)),
        whisper: has_model(models_dir, &format!("faster-whisper-large-v3-turbo")),
    }
}

pub fn port_busy(port: u16) -> bool {
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    TcpStream::connect_timeout(&addr, Duration::from_millis(220)).is_ok()
}

/// Minimaler HTTP-GET; liefert den Rumpf der Antwort.
pub fn http_get(port: u16, path: &str) -> Option<String> {
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    let mut stream = TcpStream::connect_timeout(&addr, Duration::from_millis(400)).ok()?;
    stream.set_read_timeout(Some(Duration::from_millis(1500))).ok()?;
    let request = format!("GET {path} HTTP/1.0\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n");
    stream.write_all(request.as_bytes()).ok()?;

    let mut body = String::new();
    stream.read_to_string(&mut body).ok()?;
    let payload = match body.split_once("\r\n\r\n") {
        Some((_, rest)) => rest.to_string(),
        None => body,
    };
    Some(payload)
}

/// Wert eines JSON-Feldes aus einer /health-Antwort, ohne JSON-Parser.
pub fn json_field(payload: &str, key: &str) -> Option<String> {
    let needle = format!("\"{key}\"");
    let start = payload.find(&needle)? + needle.len();
    let rest = &payload[start..];
    let colon = rest.find(':')?;
    let rest = rest[colon + 1..].trim_start();
    if let Some(stripped) = rest.strip_prefix('"') {
        let end = stripped.find('"')?;
        Some(stripped[..end].to_string())
    } else {
        let end = rest
            .find(|ch: char| ch == ',' || ch == '}')
            .unwrap_or(rest.len());
        Some(rest[..end].trim().to_string())
    }
}

pub fn probe(root: &Path, config: &crate::config::Config) -> Status {
    let server = root.join("server");
    let models_dir = PathBuf::from(&config.models_dir);
    let port_mt = port_busy(8766);
    let port_stt = port_busy(8765);
    Status {
        python: find_python(),
        gpu: detect_gpu(),
        venv_mt: inspect_venv(&server.join(".venv")),
        venv_qwen: inspect_venv(&server.join(".venv-qwen")),
        models: inspect_models(&models_dir, config),
        port_mt,
        port_stt,
        health_mt: if port_mt {
            http_get(8766, "/health")
        } else {
            None
        },
        health_stt: if port_stt {
            http_get(8765, "/health")
        } else {
            None
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dir_name_uses_last_segment() {
        assert_eq!(dir_name("facebook/nllb-200-3.3B"), "nllb-200-3.3B");
        assert_eq!(dir_name("Qwen/Qwen3-ASR-1.7B"), "Qwen3-ASR-1.7B");
        assert_eq!(dir_name("C:\\models\\mein-modell"), "mein-modell");
        assert_eq!(dir_name(""), "model");
    }

    #[test]
    fn json_field_reads_strings_and_numbers() {
        let payload = "{\"ok\":true,\"model\":\"Qwen/Qwen3-ASR-1.7B\",\"speakerTags\":false}";
        assert_eq!(
            json_field(payload, "model").as_deref(),
            Some("Qwen/Qwen3-ASR-1.7B")
        );
        assert_eq!(json_field(payload, "speakerTags").as_deref(), Some("false"));
        assert_eq!(json_field(payload, "missing"), None);
    }
}
