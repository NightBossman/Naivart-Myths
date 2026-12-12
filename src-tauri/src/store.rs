// Moduł przechowuje osady i ustawienia obok przenośnego programu.
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::io::{self, Write};
use std::path::PathBuf;
use std::sync::LazyLock;

const MAX_TIME: u64 = 253_402_300_799;
const SITE_COUNT: usize = 22;

#[derive(Clone, Copy, Serialize, Deserialize, Debug, PartialEq)]
pub struct Mix {
    master: u8,
    music: u8,
    effects: u8,
    muted: bool,
}

impl Default for Mix {
    fn default() -> Self {
        serde_json::from_str(include_str!("../../src/audio/mix.json"))
            .expect("Błędna konfiguracja dźwięku")
    }
}

impl Mix {
    fn valid(self) -> bool {
        self.master <= 100 && self.music <= 100 && self.effects <= 100
    }
}

#[derive(Clone, Copy, Default, Serialize, Deserialize, Debug, PartialEq)]
pub struct Settings {
    pub fullscreen: bool,
    pub reduced: bool,
    #[serde(default)]
    pub rtss: bool,
    #[serde(default)]
    pub audio: Mix,
}

#[derive(Deserialize)]
struct Limits {
    building: u8,
    field: u8,
    wall: u8,
}

#[derive(Deserialize)]
struct Roles {
    capital: Limits,
    settlement: Limits,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ConstructionLimits {
    total: usize,
    per_kind: usize,
}

#[derive(Deserialize)]
struct Rules {
    stock: [u32; 4],
    goods: [String; 4],
    sites: [String; SITE_COUNT],
    military: HashMap<String, HashMap<String, u8>>,
    #[serde(rename = "militaryLimit")]
    military_limit: u8,
    #[serde(rename = "outsideCapital")]
    outside_capital: Vec<String>,
    limits: Roles,
    expansion: Vec<u8>,
    #[serde(rename = "constructionLimits")]
    construction_limits: ConstructionLimits,
    #[serde(rename = "constructionSeconds")]
    construction_seconds: Vec<u64>,
    #[serde(rename = "constructionOffset")]
    construction_offset: HashMap<String, isize>,
    #[serde(rename = "harvestInterval")]
    harvest_interval: u64,
}

static RULES: LazyLock<Rules> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../src/development.json"))
        .expect("Błędna konfiguracja rozwoju osad")
});

fn levels<'de, D: serde::Deserializer<'de>>(data: D) -> Result<[u8; SITE_COUNT], D::Error> {
    let mut values = Vec::<u8>::deserialize(data)?;
    if values.len() == 15 {
        values.push(1);
    }
    if values.len() == 16 {
        values.resize(SITE_COUNT, 0);
    }
    values
        .try_into()
        .map_err(|_| serde::de::Error::custom("Błędna liczba miejsc"))
}

#[derive(Clone, Copy, Serialize, Deserialize, Debug, PartialEq)]
struct Construction {
    index: usize,
    remaining: u64,
}

// Starszy zapis zawierał pojedynczą budowę albo null.
fn construction<'de, D: serde::Deserializer<'de>>(data: D) -> Result<Vec<Construction>, D::Error> {
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum Jobs {
        List(Vec<Construction>),
        Single(Construction),
    }
    Ok(match Option::<Jobs>::deserialize(data)? {
        Some(Jobs::List(jobs)) => jobs,
        Some(Jobs::Single(job)) => vec![job],
        None => Vec::new(),
    })
}

#[derive(Clone, Serialize, Deserialize, Debug, PartialEq)]
struct Village {
    stock: [u32; 4],
    #[serde(deserialize_with = "levels")]
    levels: [u8; SITE_COUNT],
    #[serde(default)]
    updated: u64,
    #[serde(default)]
    remainder: [u16; 4],
    #[serde(default)]
    ready: [u64; 8],
    #[serde(default, deserialize_with = "construction")]
    construction: Vec<Construction>,
}

impl Default for Village {
    fn default() -> Self {
        Self {
            stock: RULES.stock,
            levels: RULES
                .sites
                .each_ref()
                .map(|p| u8::from(!RULES.military.contains_key(p))),
            updated: 0,
            remainder: [0; 4],
            ready: [0; 8],
            construction: Vec::new(),
        }
    }
}

impl Village {
    fn valid(&self, capital: bool) -> bool {
        let limits = &RULES.construction_limits;
        if self.construction.len() > limits.total || !self.valid_state(capital) {
            return false;
        }
        let mut occupied = [false; SITE_COUNT];
        let mut counts = [0; 2];
        for &job in &self.construction {
            if !self.valid_job(job, capital) || occupied[job.index] {
                return false;
            }
            occupied[job.index] = true;
            let kind = usize::from(RULES.goods.contains(&RULES.sites[job.index]));
            counts[kind] += 1;
            if counts[kind] > limits.per_kind {
                return false;
            }
        }
        true
    }

    fn valid_job(&self, job: Construction, capital: bool) -> bool {
        let Some(place) = RULES.sites.get(job.index) else {
            return false;
        };
        let offset = *RULES.construction_offset.get(place).unwrap_or(&0);
        let level = usize::from(self.levels[job.index]);
        let duration = level
            .checked_add_signed(offset)
            .and_then(|i| RULES.construction_seconds.get(i));
        if !duration.is_some_and(|&seconds| (1..=seconds).contains(&job.remaining)) {
            return false;
        }
        let mut finished = self.clone();
        finished.levels[job.index] += 1;
        finished.valid_state(capital)
    }

    fn valid_state(&self, capital: bool) -> bool {
        let limits = if capital {
            &RULES.limits.capital
        } else {
            &RULES.limits.settlement
        };
        self.remainder.iter().all(|&part| part < 3600)
            && self.updated <= MAX_TIME
            && self
                .ready
                .iter()
                .all(|&time| time <= self.updated + RULES.harvest_interval)
            && RULES.sites.iter().zip(self.levels).all(|(place, level)| {
                if let Some(needs) = RULES.military.get(place) {
                    return level == 0
                        || (level <= RULES.military_limit
                            && !(capital && RULES.outside_capital.contains(place))
                            && needs.iter().all(|(key, minimum)| {
                                RULES
                                    .sites
                                    .iter()
                                    .position(|p| p == key)
                                    .is_some_and(|i| self.levels[i] >= *minimum)
                            }));
                }
                let limit = if place == "wall" {
                    limits.wall
                } else if RULES.goods.contains(place) {
                    limits.field
                } else {
                    limits.building
                };
                (1..=limit).contains(&level)
            })
    }
}

#[derive(Clone, Serialize, Deserialize, Debug, PartialEq)]
struct Settlement {
    name: String,
    #[serde(flatten)]
    village: Village,
}

#[derive(Clone, Default, Serialize, Deserialize, Debug, PartialEq)]
pub struct Progress {
    #[serde(flatten)]
    capital: Village,
    #[serde(default)]
    latest: u64,
    #[serde(default)]
    settlements: Vec<Settlement>,
}

impl Progress {
    fn valid(&self) -> bool {
        let villa = RULES
            .sites
            .iter()
            .position(|place| place == "villa")
            .unwrap();
        self.capital.valid(true)
            && self.latest <= MAX_TIME
            && self.settlements.len() <= RULES.expansion.len()
            && self.settlements.iter().enumerate().all(|(i, settlement)| {
                self.capital.levels[villa] >= RULES.expansion[i]
                    && valid_name(&settlement.name)
                    && settlement.village.valid(false)
            })
    }
}

#[derive(Clone, Default, Serialize, Deserialize, Debug, PartialEq)]
pub struct Profile {
    pub settings: Settings,
    pub villages: [Option<String>; 3],
    #[serde(default)]
    pub progress: [Progress; 3],
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum Failure {
    Read,
    Write,
    Name,
    Slot,
    Display,
}

#[derive(Serialize, Deserialize)]
struct Save {
    version: u8,
    profile: Profile,
}

pub struct Store {
    path: PathBuf,
    pub profile: Profile,
}

fn valid_name(name: &str) -> bool {
    (1..=24).contains(&name.encode_utf16().count())
        && name.trim() == name
        && name.chars().any(char::is_alphanumeric)
        && name
            .chars()
            .all(|c| c.is_alphanumeric() || " -’'".contains(c))
}

impl Store {
    pub fn open(path: PathBuf) -> Result<Self, Failure> {
        let profile = match fs::read(&path) {
            Ok(bytes) => {
                let save: Save = serde_json::from_slice(&bytes).map_err(|_| Failure::Read)?;
                if save.version != 1
                    || !save.profile.settings.audio.valid()
                    || !save.profile.progress.iter().all(Progress::valid)
                    || !save
                        .profile
                        .villages
                        .iter()
                        .flatten()
                        .all(|n| valid_name(n))
                {
                    return Err(Failure::Read);
                }
                save.profile
            }
            Err(err) if err.kind() == io::ErrorKind::NotFound => Profile::default(),
            Err(_) => return Err(Failure::Read),
        };
        Ok(Self { path, profile })
    }

    fn persist(&mut self, profile: Profile) -> Result<Profile, Failure> {
        let save = Save {
            version: 1,
            profile,
        };
        let temp = self.path.with_extension("json.tmp");
        let write = || -> io::Result<()> {
            let mut file = fs::File::options()
                .create(true)
                .write(true)
                .truncate(false)
                .open(&temp)?;
            file.try_lock()?;
            if Self::open(self.path.clone()).map(|store| store.profile) != Ok(self.profile.clone())
            {
                return Err(io::Error::other("Zapis uległ zmianie"));
            }
            file.set_len(0)?;
            file.write_all(&serde_json::to_vec(&save)?)?;
            file.sync_all()?;
            fs::rename(&temp, &self.path)
        };
        write().map_err(|_| Failure::Write)?;
        self.profile = save.profile;
        Ok(self.profile.clone())
    }

    pub fn found(
        &mut self,
        slot: usize,
        name: &str,
        previous: Option<String>,
        updated: u64,
    ) -> Result<Profile, Failure> {
        let name = name.trim();
        if !valid_name(name) {
            return Err(Failure::Name);
        }
        let mut next = self.profile.clone();
        let entry = next.villages.get_mut(slot).ok_or(Failure::Slot)?;
        if *entry != previous {
            return Err(Failure::Slot);
        }
        *entry = Some(name.to_string());
        next.progress[slot] = Progress::default();
        next.progress[slot].capital.updated = updated;
        next.progress[slot].latest = updated;
        if !next.progress[slot].valid() {
            return Err(Failure::Write);
        }
        self.persist(next)
    }

    pub fn save_progress(&mut self, slot: usize, progress: Progress) -> Result<Profile, Failure> {
        let mut next = self.profile.clone();
        if !matches!(next.villages.get(slot), Some(Some(_))) {
            return Err(Failure::Slot);
        }
        if progress.settlements.iter().any(|s| !valid_name(&s.name)) {
            return Err(Failure::Name);
        }
        if !progress.valid() || progress.latest < next.progress[slot].latest {
            return Err(Failure::Write);
        }
        next.progress[slot] = progress;
        self.persist(next)
    }

    pub fn configure(&mut self, settings: Settings) -> Result<Profile, Failure> {
        if !settings.audio.valid() {
            return Err(Failure::Write);
        }
        self.persist(Profile {
            settings,
            ..self.profile.clone()
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn path(label: &str) -> PathBuf {
        std::env::temp_dir().join(format!("naivart-{}-{label}.json", std::process::id()))
    }

    #[test]
    fn villages_and_settings_survive_reopening() {
        let file = path("save");
        let mut store = Store::open(file.clone()).unwrap();
        store.found(2, "  Łąka  ", None, 0).unwrap();
        let settings = Settings {
            fullscreen: true,
            reduced: false,
            rtss: true,
            audio: Mix {
                master: 42,
                music: 0,
                effects: 100,
                muted: true,
            },
        };
        store.configure(settings).unwrap();
        store.found(0, "Rzym", None, 0).unwrap();
        assert_eq!(store.found(2, "Las", None, 0), Err(Failure::Slot));
        assert_eq!(
            Store::open(file.clone()).unwrap().profile,
            Profile {
                settings,
                villages: [Some("Rzym".into()), None, Some("Łąka".into())],
                ..Profile::default()
            }
        );
        store.found(2, "Las", Some("Łąka".into()), 0).unwrap();
        assert_eq!(
            Store::open(file.clone()).unwrap().profile.villages[2].as_deref(),
            Some("Las")
        );
        fs::remove_file(file).unwrap();
    }

    #[test]
    fn progress_is_local_to_a_slot_and_resets_on_replacement() {
        let file = path("progress");
        let mut store = Store::open(file.clone()).unwrap();
        let mut progress = Progress::default();
        progress.capital.levels[14] = 2;
        progress.capital.stock[3] += 10;
        assert_eq!(store.save_progress(1, progress.clone()), Err(Failure::Slot));
        store.found(1, "Las", None, 0).unwrap();
        store.save_progress(1, progress.clone()).unwrap();
        store.found(0, "Las", None, 0).unwrap();
        let mut invalid = progress.clone();
        invalid.capital.levels[0] = 0;
        assert_eq!(store.save_progress(1, invalid), Err(Failure::Write));
        let mut store = Store::open(file.clone()).unwrap();
        assert_eq!(store.profile.progress[0], Progress::default());
        assert_eq!(store.profile.progress[1], progress);
        store.found(1, "Las", Some("Las".into()), 0).unwrap();
        assert_eq!(store.profile.progress[1], Progress::default());
        fs::remove_file(file).unwrap();
    }

    #[test]
    fn time_limit_survives_rollback_and_resets_only_with_the_slot() {
        let file = path("clock");
        let mut store = Store::open(file.clone()).unwrap();
        store.found(0, "Las", None, 2000).unwrap();
        let mut progress = store.profile.progress[0].clone();
        progress.capital.updated = 1000;
        store.save_progress(0, progress.clone()).unwrap();
        let mut store = Store::open(file.clone()).unwrap();
        assert_eq!(store.profile.progress[0].latest, 2000);
        for invalid in [1000, MAX_TIME + 1] {
            progress.latest = invalid;
            assert_eq!(
                store.save_progress(0, progress.clone()),
                Err(Failure::Write)
            );
        }
        store.found(0, "Gaj", Some("Las".into()), 1000).unwrap();
        assert_eq!(store.profile.progress[0].latest, 1000);
        fs::remove_file(file).unwrap();
    }

    #[test]
    fn construction_survives_reopening_and_respects_local_limits() {
        let file = path("construction");
        let mut store = Store::open(file.clone()).unwrap();
        store.found(0, "Gród", None, 100).unwrap();
        let mut progress = store.profile.progress[0].clone();
        progress.capital.levels[1] = 5;
        let job = |index, remaining| Construction { index, remaining };
        progress.capital.construction = vec![job(0, 15), job(8, 7), job(16, 50)];
        let village = Village {
            updated: 100,
            construction: vec![job(8, 7), job(7, 5), job(0, 10)],
            ..Village::default()
        };
        progress.settlements.push(Settlement {
            name: "Las".into(),
            village,
        });
        store.save_progress(0, progress.clone()).unwrap();
        for (index, remaining) in [(0, 0), (0, 16), (8, 11), (17, 1), (SITE_COUNT, 1)] {
            let mut invalid = progress.clone();
            invalid.capital.construction = vec![job(index, remaining)];
            assert_eq!(store.save_progress(0, invalid), Err(Failure::Write));
        }
        for indices in [vec![0, 0], vec![7, 8, 9], vec![0, 15, 16], vec![0, 1, 7, 8]] {
            let mut invalid = progress.clone();
            invalid.capital.construction = indices.into_iter().map(|i| job(i, 1)).collect();
            assert_eq!(store.save_progress(0, invalid), Err(Failure::Write));
        }
        let mut invalid = progress.clone();
        invalid.settlements[0].village.levels[8] = RULES.limits.settlement.field;
        assert_eq!(store.save_progress(0, invalid), Err(Failure::Write));
        assert_eq!(
            Store::open(file.clone()).unwrap().profile.progress[0],
            progress
        );
        fs::remove_file(file).unwrap();
    }

    #[test]
    fn single_construction_keeps_its_remaining_time() {
        let mut old = serde_json::to_value(Progress::default()).unwrap();
        old["construction"] = serde_json::json!({"index": 7, "remaining": 4});
        let progress: Progress = serde_json::from_value(old.clone()).unwrap();
        assert!(progress.valid());
        assert_eq!(
            progress.capital.construction,
            [Construction {
                index: 7,
                remaining: 4
            }]
        );
        old["construction"] = serde_json::Value::Null;
        let idle: Progress = serde_json::from_value(old).unwrap();
        assert_eq!(idle, Progress::default());
    }

    #[test]
    fn military_levels_require_local_buildings_and_survive_reopening() {
        let file = path("military");
        let old = serde_json::json!({
            "stock": [940, 31, 2, 0],
            "levels": [3,5,1,1,3,1,1,2,1,3,1,2,3,1,3,6]
        });
        let mut data = old.clone();
        data["settlements"] = serde_json::json!([old]);
        data["settlements"][0]["name"] = "Gaj".into();
        let mut progress: Progress = serde_json::from_value(data).unwrap();
        assert!(progress.valid());
        assert!(progress.capital.construction.is_empty());
        assert!(progress.settlements[0].village.construction.is_empty());
        assert_eq!(progress.capital.levels[15], 6);
        assert_eq!(
            progress.capital.levels,
            progress.settlements[0].village.levels
        );
        progress.capital.levels[16..].copy_from_slice(&[1, 20, 5, 20, 0, 0]);
        assert!(progress.valid());
        for i in [20, 21] {
            progress.capital.levels[i] = 1;
            assert!(!progress.valid());
            progress.capital.levels[i] = 0;
        }
        progress.settlements[0].village.levels[16..].copy_from_slice(&[1, 20, 5, 20, 1, 20]);
        assert!(progress.valid());
        for (index, level) in [
            (0, 2),
            (4, 2),
            (16, 0),
            (17, 19),
            (18, 4),
            (19, 19),
            (20, 21),
        ] {
            let mut invalid = progress.clone();
            invalid.settlements[0].village.levels[index] = level;
            assert!(!invalid.valid());
        }
        let mut store = Store::open(file.clone()).unwrap();
        store.found(0, "Las", None, 0).unwrap();
        store.save_progress(0, progress.clone()).unwrap();
        assert_eq!(
            Store::open(file.clone()).unwrap().profile.progress[0],
            progress
        );
        fs::remove_file(file).unwrap();
    }

    #[test]
    fn migrated_villages_keep_their_fields_and_gain_a_wall() {
        let file = path("migration");
        let old = serde_json::json!({
            "stock": [940, 31, 2, 0],
            "levels": [3,2,1,1,1,1,1,2,1,3,1,2,3,1,3]
        });
        let data = serde_json::json!({"version": 1, "profile": {
            "villages": ["Las", null, null], "settings": Settings::default(),
            "progress": [old,old,old]
        }});
        fs::write(&file, data.to_string()).unwrap();
        let mut store = Store::open(file.clone()).unwrap();
        let mut progress = store.profile.progress[0].clone();
        assert_eq!(
            progress.capital.levels,
            [3, 2, 1, 1, 1, 1, 1, 2, 1, 3, 1, 2, 3, 1, 3, 1, 0, 0, 0, 0, 0, 0]
        );
        assert_eq!(progress.capital.stock, [940, 31, 2, 0]);
        progress.settlements.push(Settlement {
            name: "Gaj".into(),
            village: Village::default(),
        });
        assert!(!progress.valid());
        progress.capital.levels[1] = 25;
        progress.capital.levels[7] = 20;
        progress.capital.levels[15] = 20;
        progress.capital.updated = 2000;
        progress.capital.ready[0] = 2600;
        progress.capital.remainder[0] = 123;
        progress.settlements[0].name = "???".into();
        assert_eq!(store.save_progress(0, progress.clone()), Err(Failure::Name));
        progress.settlements[0].name = "Gaj".into();
        for (index, max) in [(0, 20), (7, 10), (15, 15)] {
            progress.settlements[0].village.levels[index] = max + 1;
            assert_eq!(
                store.save_progress(0, progress.clone()),
                Err(Failure::Write)
            );
            progress.settlements[0].village.levels[index] = max;
        }
        store.save_progress(0, progress.clone()).unwrap();
        assert_eq!(
            Store::open(file.clone()).unwrap().profile.progress[0],
            progress
        );
        fs::remove_file(file).unwrap();
    }

    #[test]
    fn old_saves_gain_sound_settings_without_losing_villages() {
        let file = path("legacy");
        let data = br#"{"version":1,"profile":{"settings":{"fullscreen":true,"reduced":true},"villages":["Las",null,null]}}"#;
        fs::write(&file, data).unwrap();
        let mut store = Store::open(file.clone()).unwrap();
        let mut settings = store.profile.settings;
        assert!(settings.fullscreen && settings.reduced);
        assert!(!settings.rtss);
        assert_eq!(settings.audio, Mix::default());
        settings.audio.music = 101;
        assert_eq!(store.configure(settings), Err(Failure::Write));
        assert_eq!(fs::read(&file).unwrap(), data);
        settings.audio.music = 0;
        store.configure(settings).unwrap();
        let profile = Store::open(file.clone()).unwrap().profile;
        assert_eq!(profile.settings, settings);
        assert_eq!(profile.villages[0].as_deref(), Some("Las"));
        assert_eq!(profile.progress[0], Progress::default());
        fs::remove_file(file).unwrap();
    }

    #[test]
    fn rejects_invalid_data_and_does_not_commit_a_failed_write() {
        let mut store = Store::open(path("absent").join("game.json")).unwrap();
        for name in [" ", "---", "a\nb", "<img>", "1234567890123456789012345"] {
            assert_eq!(store.found(0, name, None, 0), Err(Failure::Name));
        }
        assert_eq!(store.found(3, "Las", None, 0), Err(Failure::Slot));
        assert_eq!(store.found(0, "Las", None, 0), Err(Failure::Write));
        assert_eq!(store.profile, Profile::default());
    }

    #[test]
    fn protects_unknown_and_corrupt_saves() {
        let file = path("invalid");
        let future = Save {
            version: 2,
            profile: Profile::default(),
        };
        for data in [vec![0], serde_json::to_vec(&future).unwrap()] {
            fs::write(&file, &data).unwrap();
            assert!(matches!(Store::open(file.clone()), Err(Failure::Read)));
            assert_eq!(fs::read(&file).unwrap(), data);
        }
        fs::remove_file(file).unwrap();
    }
}
