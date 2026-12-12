//! Projektpfade und die Konfigurationsdatei `ytlt.config.json`.
//!
//! Die Schluessel sind absichtlich dieselben wie in `setup.ps1`, damit beide
//! Welten dieselbe Datei lesen und schreiben koennen.

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Device {
    Auto,
    Cuda,
    Cpu,
}

impl Device {
    pub fn label(self) -> &'static str {
        match self {
            Device::Auto => "auto",
            Device::Cuda => "cuda",
            Device::Cpu => "cpu",
        }
    }

    pub fn all() -> [Device; 3] {
        [Device::Auto, Device::Cuda, Device::Cpu]
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum SttBackend {
    #[serde(rename = "qwen3-asr")]
    Qwen3Asr,
    Whisper,
    Nemotron,
}

impl SttBackend {
    pub fn label(self) -> &'static str {
        match self {
            SttBackend::Qwen3Asr => "qwen3-asr",
            SttBackend::Whisper => "whisper",
            SttBackend::Nemotron => "nemotron",
        }
    }

    pub fn all() -> [SttBackend; 3] {
        [SttBackend::Qwen3Asr, SttBackend::Whisper, SttBackend::Nemotron]
    }
}

/// Aufbau von `ytlt.config.json`. Unbekannte Schluessel gehen beim Speichern
/// nicht verloren, weil wir zusaetzlich als `serde_json::Value` lesen.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Config {
    #[serde(rename = "modelsDir", default = "default_models_dir")]
    pub models_dir: String,
    #[serde(default)]
    pub device: Device,
    #[serde(rename = "sttBackend", default)]
    pub stt_backend: SttBackend,
    #[serde(default)]
    pub language: String,
    #[serde(rename = "mtModel", default = "default_mt_model")]
    pub mt_model: String,
    #[serde(rename = "qwenModel", default = "default_qwen_model")]
    pub qwen_model: String,
    #[serde(rename = "partialMs", default = "default_partial_ms")]
    pub partial_ms: u32,
    #[serde(rename = "silenceMs", default = "default_silence_ms")]
    pub silence_ms: u32,
    #[serde(rename = "nemotronSpeakers", default)]
    pub nemotron_speakers: bool,
    #[serde(rename = "nemotronUrl", default = "default_nemotron_url")]
    pub nemotron_url: String,
}

fn default_models_dir() -> String {
    home_dir()
        .map(|home| home.join("models").to_string_lossy().to_string())
        .unwrap_or_else(|| "models".to_string())
}

fn default_mt_model() -> String {
    "facebook/nllb-200-3.3B".to_string()
}

fn default_qwen_model() -> String {
    "Qwen/Qwen3-ASR-1.7B".to_string()
}

fn default_partial_ms() -> u32 {
    700
}

fn default_silence_ms() -> u32 {
    500
}

fn default_nemotron_url() -> String {
    "http://127.0.0.1:8080".to_string()
}

impl Default for Device {
    fn default() -> Self {
        Device::Auto
    }
}

impl Default for SttBackend {
    fn default() -> Self {
        SttBackend::Qwen3Asr
    }
}

impl Default for Config {
    fn default() -> Self {
        Config {
            models_dir: default_models_dir(),
            device: Device::default(),
            stt_backend: SttBackend::default(),
            language: String::new(),
            mt_model: default_mt_model(),
            qwen_model: default_qwen_model(),
            partial_ms: default_partial_ms(),
            silence_ms: default_silence_ms(),
            nemotron_speakers: false,
            nemotron_url: default_nemotron_url(),
        }
    }
}

pub fn home_dir() -> Option<PathBuf> {
    std::env::var_os("USERPROFILE")
        .or_else(|| std::env::var_os("HOME"))
        .map(PathBuf::from)
        .filter(|p| !p.as_os_str().is_empty())
}

/// Sucht den Projektordner: der Ordner mit `server/download_models.py`.
pub fn find_root() -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Ok(exe) = std::env::current_exe() {
        candidates.extend(exe.ancestors().map(Path::to_path_buf));
    }
    if let Ok(cwd) = std::env::current_dir() {
        candidates.extend(cwd.ancestors().map(Path::to_path_buf));
    }
    candidates
        .into_iter()
        .find(|dir| dir.join("server").join("download_models.py").is_file())
}

impl Config {
    pub fn path(root: &Path) -> PathBuf {
        root.join("ytlt.config.json")
    }

    /// Liest die Datei; fehlende oder kaputte Dateien ergeben Standardwerte.
    pub fn load(root: &Path) -> Config {
        let path = Config::path(root);
        let Ok(raw) = fs::read_to_string(&path) else {
            return Config::default();
        };
        serde_json::from_str(&raw).unwrap_or_default()
    }

    /// Speichert die Datei und behaelt unbekannte Schluessel bei.
    pub fn save(&self, root: &Path) -> std::io::Result<()> {
        let path = Config::path(root);
        let mut value = fs::read_to_string(&path)
            .ok()
            .and_then(|raw| serde_json::from_str::<serde_json::Value>(&raw).ok())
            .unwrap_or_else(|| serde_json::Value::Object(serde_json::Map::new()));

        let own = serde_json::to_value(self).map_err(std::io::Error::other)?;
        if let (serde_json::Value::Object(target), serde_json::Value::Object(source)) =
            (&mut value, own)
        {
            for (key, entry) in source {
                target.insert(key, entry);
            }
        }

        let text = serde_json::to_string_pretty(&value).map_err(std::io::Error::other)?;
        fs::write(path, text + "\n")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn config_roundtrip_keeps_foreign_keys() {
        let dir = std::env::temp_dir().join("ytlt-config-test");
        let _ = fs::create_dir_all(&dir);
        let path = Config::path(&dir);
        fs::write(&path, "{\"unknown\": 42, \"device\": \"cpu\"}").unwrap();

        let mut config = Config::load(&dir);
        assert_eq!(config.device, Device::Cpu);
        config.language = "ja".to_string();
        config.save(&dir).unwrap();

        let raw = fs::read_to_string(&path).unwrap();
        let value: serde_json::Value = serde_json::from_str(&raw).unwrap();
        assert_eq!(value["unknown"], 42);
        assert_eq!(value["language"], "ja");
        assert_eq!(value["device"], "cpu");

        let _ = fs::remove_file(&path);
        let _ = fs::remove_dir(&dir);
    }
}
