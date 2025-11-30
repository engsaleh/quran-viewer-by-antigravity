const API_BASE = 'https://api.quran.com/api/v4';

const app = {
    state: {
        currentView: 'list', // 'list' or 'detail'
        chapters: [],
        currentChapter: null,
        verses: [],
        audioData: null,
        currentAudio: null,
        isPlaying: false,
        currentVerseKey: null
    },

    init() {
        this.cacheDOM();
        this.fetchChapters();
    },

    cacheDOM() {
        this.dom = {
            content: document.getElementById('content'),
            loading: document.getElementById('loading'),
            error: document.getElementById('error')
        };
    },

    setLoading(isLoading) {
        if (isLoading) {
            this.dom.loading.classList.remove('hidden');
            this.dom.content.classList.add('hidden');
        } else {
            this.dom.loading.classList.add('hidden');
            this.dom.content.classList.remove('hidden');
        }
    },

    setError(msg) {
        this.dom.error.textContent = msg;
        this.dom.error.classList.remove('hidden');
        this.dom.loading.classList.add('hidden');
        this.dom.content.classList.add('hidden');
    },

    async fetchChapters() {
        this.setLoading(true);
        try {
            const response = await fetch(`${API_BASE}/chapters`);
            if (!response.ok) throw new Error('Failed to fetch chapters');
            const data = await response.json();
            this.state.chapters = data.chapters;
            this.renderSurahList();
        } catch (err) {
            this.setError(err.message);
        } finally {
            this.setLoading(false);
        }
    },

    async fetchVerses(chapterId) {
        this.setLoading(true);
        try {
            // Using Uthmani script as requested
            const versesResponse = await fetch(`${API_BASE}/quran/verses/uthmani?chapter_number=${chapterId}`);
            if (!versesResponse.ok) throw new Error('Failed to fetch verses');
            const versesData = await versesResponse.json();
            this.state.verses = versesData.verses;
            this.state.currentChapter = this.state.chapters.find(c => c.id === chapterId);

            // Fetch Audio
            // Reciter 7 = Mishary Rashid Alafasy (default in many apps, good quality)
            const audioResponse = await fetch(`${API_BASE}/chapter_recitations/7/${chapterId}?segments=true`);
            if (!audioResponse.ok) throw new Error('Failed to fetch audio');
            const audioData = await audioResponse.json();
            this.state.audioData = audioData.audio_file;

            this.renderSurahDetail();
        } catch (err) {
            this.setError(err.message);
        } finally {
            this.setLoading(false);
        }
    },

    renderSurahList() {
        this.state.currentView = 'list';
        this.stopAudio(); // Stop any playing audio
        const html = `
            <div class="surah-list">
                ${this.state.chapters.map(chapter => `
                    <div class="surah-card" onclick="app.handleSurahClick(${chapter.id})">
                        <div class="surah-number">${chapter.id}</div>
                        <div class="surah-info">
                            <span class="surah-name-en">${chapter.name_simple}</span>
                            <span class="surah-name-ar">${chapter.name_arabic}</span>
                        </div>
                    </div>
                `).join('')}
            </div>
        `;
        this.dom.content.innerHTML = html;
        this.dom.error.classList.add('hidden');
    },

    renderSurahDetail() {
        this.state.currentView = 'detail';
        const chapter = this.state.currentChapter;

        const html = `
            <div class="surah-detail">
                <div class="surah-header">
                    <button class="back-btn" onclick="app.handleBackClick()">← Back to List</button>
                    <h2>${chapter.name_simple} - ${chapter.name_arabic}</h2>
                </div>
                <div class="verses-container">
                    ${this.state.verses.map(verse => `
                        <div class="verse" id="verse-${verse.verse_key.replace(':', '-')}">
                            <div class="verse-text">${verse.text_uthmani}</div>
                            <div class="verse-controls">
                                <button class="play-btn" onclick="app.playAyah('${verse.verse_key}')">
                                    ▶ Play Ayah
                                </button>
                                <span class="verse-number">Verse ${verse.verse_key.split(':')[1]}</span>
                            </div>
                        </div>
                    `).join('')}
                </div>
            </div>
        `;
        this.dom.content.innerHTML = html;
        window.scrollTo(0, 0);
    },

    handleSurahClick(chapterId) {
        this.fetchVerses(chapterId);
    },

    handleBackClick() {
        this.renderSurahList();
    },

    playAyah(verseKey) {
        if (!this.state.audioData) return;

        // Find timestamp for this verse
        // The API returns timestamps in milliseconds
        const timestamp = this.state.audioData.timestamps.find(t => t.verse_key === verseKey);
        if (!timestamp) {
            console.error('No timestamp found for verse:', verseKey);
            return;
        }

        // If we already have an audio object, use it. Otherwise create one.
        if (!this.state.currentAudio) {
            this.state.currentAudio = new Audio(this.state.audioData.audio_url);
        } else if (this.state.currentAudio.src !== this.state.audioData.audio_url) {
            this.state.currentAudio.src = this.state.audioData.audio_url;
        }

        const startTime = timestamp.timestamp_from / 1000;
        const endTime = timestamp.timestamp_to / 1000;

        this.state.currentAudio.currentTime = startTime;
        this.state.currentAudio.play();
        this.state.isPlaying = true;
        this.state.currentVerseKey = verseKey;

        // Update UI to show playing state (optional but good)
        this.updatePlayButtonUI(verseKey, true);

        // Stop when we reach the end of the segment
        // We use a timeupdate listener to check if we've passed the end time
        const checkTime = () => {
            if (this.state.currentAudio.currentTime >= endTime) {
                this.state.currentAudio.pause();
                this.state.isPlaying = false;
                this.state.currentAudio.removeEventListener('timeupdate', checkTime);
                this.updatePlayButtonUI(verseKey, false);
            }
        };

        // Remove any existing listeners to avoid stacking
        this.state.currentAudio.onpause = () => {
            this.state.currentAudio.removeEventListener('timeupdate', checkTime);
            this.updatePlayButtonUI(verseKey, false);
        };

        this.state.currentAudio.addEventListener('timeupdate', checkTime);
    },

    stopAudio() {
        if (this.state.currentAudio) {
            this.state.currentAudio.pause();
            this.state.currentAudio = null;
        }
    },

    updatePlayButtonUI(verseKey, isPlaying) {
        // Reset all buttons first
        document.querySelectorAll('.play-btn').forEach(btn => {
            btn.textContent = '▶ Play Ayah';
            btn.classList.remove('playing');
        });

        if (isPlaying) {
            const btn = document.querySelector(`#verse-${verseKey.replace(':', '-')} .play-btn`);
            if (btn) {
                btn.textContent = '⏸ Playing...';
                btn.classList.add('playing');
            }
        }
    }
};

// Initialize app when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    app.init();
});
