"use client";
import axios from "axios";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useRouter } from "next/navigation";
// import {use}
type Mode = "yt-to-spotify" | "spotify-to-spotify";
type TrackStatus = "pending" | "completed" | "not_found";
const scopes = ['playlist-modify-public', 'playlist-modify-private', 'user-library-modify', 'user-library-read', 'user-read-playback-state', 'user-modify-playback-state', 'user-read-email']

interface connectionCredentials {
    clientId: string,
    clientSecret: string,
    email: string
}

interface MigrationProgress {
    currentPlaylist: number;
    totalPlaylists: number;
    currentTrack: number;
    totalTracks: number;
    completedTracks: number;
}

interface MigrationTrack {
    id: string;
    name: string;
    uri: string;
    trackUrl: string;
    thumbnail: string;
    status: TrackStatus;
    selected?: boolean;
    artists?: Array<{ name?: string } | string>;
    artist?: string;
    sourceYtArtistName?: string;
    targetTrackName?: string;
    targetTrackUrl?: string;
    targetTrackArtists?: string[];
    targetTrackAlbum?: string;
    targetTrackThumbnail?: string;
    searchQuery?: string;
    matchConfidence?: number | null;
}

interface MigrationPlaylist {
    id: string;
    name: string;
    trackCount: number;
    thumbnail: string;
    tracks: MigrationTrack[];
    expanded?: boolean;
}

interface TrackCompleteEvent {
    type: "track_complete";
    playlistId?: string;
    playlistName?: string;
    trackId?: string;
    trackName?: string;
    message?: string;
    status?: TrackStatus;
    sourceArtistName?: string;
    searchQuery?: string;
    matchConfidence?: number | null;
    targetTrackName?: string;
    targetTrackUrl?: string;
    targetTrackArtists?: string[];
    targetTrackAlbum?: string;
    targetTrackThumbnail?: string;
    progress?: MigrationProgress;
}

function normalizeTrackStatus(status?: string, message?: string): TrackStatus {
    if (status === "completed" || status === "not_found" || status === "pending") {
        return status;
    }

    if (!status && !message) {
        return "pending";
    }

    if (message?.startsWith("Failed:") || message?.startsWith("Not found:")) {
        return "not_found";
    }

    return "completed";
}

function getTrackArtistText(track: MigrationTrack): string {
    if (track.sourceYtArtistName) {
        return track.sourceYtArtistName;
    }

    if (Array.isArray(track.artists)) {
        return track.artists
            .map((artist) => typeof artist === "string" ? artist : artist.name || "")
            .filter(Boolean)
            .join(", ");
    }

    return track.artist || "";
}

function formatConfidence(matchConfidence?: number | null): string | null {
    return typeof matchConfidence === "number" ? `${matchConfidence}% confidence` : null;
}

export default function Migration() {
    const router = useRouter();
    const { user } = useAuth();
    const [mode, setMode] = useState<Mode>("spotify-to-spotify");
    const [processed, setProcessed] = useState(0);
    const [totalTracks, setTotalTracks] = useState(0);
    const [isRunning, setIsRunning] = useState(false);
    const [migrationStatus, setMigrationStatus] = useState<string>('');
    const [currentPlaylistName, setCurrentPlaylistName] = useState<string>('');
    const [detailedProgress, setDetailedProgress] = useState<MigrationProgress | null>(null);
    const [isSourceVerifed, setIsSourceVerifed] = useState(false);
    const [isTargetVerifed, setIsTargetVerifed] = useState(false);
    const [isYtVerifed, setIsYtVerifed] = useState(false);
    const [sourceCreds, setSourceCreds] = useState<connectionCredentials>({
        clientId: '',
        clientSecret: '',
        email: ''
    })
    const [targetCreds, setTargetCreds] = useState<connectionCredentials>({
        clientId: '',
        clientSecret: '',
        email: ''
    })
    const [sourceYtCreds, setSourceYtCreds] = useState<connectionCredentials>({
        clientId: '',
        clientSecret: '',
        email: ''
    })
    const [sourceSpotifyPlaylists, setSourceSpotifyPlaylists] = useState<MigrationPlaylist[]>([]);
    const [sourceYtPlaylists, setSourceYtPlaylists] = useState<MigrationPlaylist[]>([]);
    const [isLoadingConnect, setIsLoadingConnect] = useState(false);
    const [isFetchingPlaylists, setIsFetchingPlaylists] = useState(false);
    const [loadingPlaylistId, setLoadingPlaylistId] = useState<string | number | null>(null);

    useEffect(() => {
        if (user) {
            getCreds()
        }
    }, [user]);

    // SSE connection for real-time migration updates
    useEffect(() => {
        if (!user?.id) return;

        console.log('Establishing SSE connection for user:', user.id);
        const eventSource = new EventSource(`/api/migration-events?userId=${user.id}`);

        eventSource.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);
                console.log('Migration event received:', data.type, data);

                switch (data.type) {
                    case 'connected':
                        console.log('SSE connected for migration updates');
                        break;

                    case 'start':
                        setMigrationStatus('Migration started...');
                        if (data.progress) {
                            setDetailedProgress(data.progress);
                            setTotalTracks(data.progress.totalTracks);
                        }
                        break;

                    case 'playlist_start':
                        setMigrationStatus(`Starting ${data.playlistName}...`);
                        setCurrentPlaylistName(data.playlistName || '');
                        if (data.progress) {
                            setDetailedProgress(data.progress);
                        }
                        break;

                    case 'track_complete':
                        const trackEvent = data as TrackCompleteEvent;
                        if (data.progress) {
                            setDetailedProgress(data.progress);
                            setProcessed(data.progress.completedTracks);
                        }
                        setMigrationStatus(data.message || 'Processing tracks...');

                        // Update individual track status in the UI (handle both Spotify and YouTube)
                        if (trackEvent.trackId && trackEvent.playlistId) {
                            const newStatus = normalizeTrackStatus(trackEvent.status, trackEvent.message);

                            const updatePlaylistState = (prev: MigrationPlaylist[]) => {
                                return prev.map((playlist) => {
                                    if (playlist.id !== trackEvent.playlistId) {
                                        return playlist;
                                    }

                                    return {
                                        ...playlist,
                                        tracks: (playlist.tracks || []).map((track) => {
                                            if (track.id !== trackEvent.trackId) {
                                                return track;
                                            }

                                            return {
                                                ...track,
                                                status: newStatus,
                                                sourceYtArtistName: trackEvent.sourceArtistName ?? track.sourceYtArtistName,
                                                searchQuery: trackEvent.searchQuery ?? track.searchQuery,
                                                matchConfidence: trackEvent.matchConfidence ?? track.matchConfidence,
                                                targetTrackName: trackEvent.targetTrackName ?? track.targetTrackName,
                                                targetTrackUrl: trackEvent.targetTrackUrl ?? track.targetTrackUrl,
                                                targetTrackArtists: trackEvent.targetTrackArtists ?? track.targetTrackArtists,
                                                targetTrackAlbum: trackEvent.targetTrackAlbum ?? track.targetTrackAlbum,
                                                targetTrackThumbnail: trackEvent.targetTrackThumbnail ?? track.targetTrackThumbnail
                                            };
                                        })
                                    };
                                });
                            };

                            // Update the appropriate state based on current mode
                            if (mode === "spotify-to-spotify") {
                                setSourceSpotifyPlaylists(updatePlaylistState);
                            } else if (mode === "yt-to-spotify") {
                                setSourceYtPlaylists(updatePlaylistState);
                            }
                        }
                        break;

                    case 'playlist_complete':
                        setMigrationStatus(`Completed ${data.playlistName}`);
                        if (data.progress) {
                            setDetailedProgress(data.progress);
                            setProcessed(data.progress.completedTracks);
                        }
                        break;

                    case 'playlist_error':
                        setMigrationStatus(`Error in ${data.playlistName}: ${data.error}`);
                        break;

                    case 'complete':
                        setMigrationStatus('Migration completed successfully!');
                        if (data.progress) {
                            setProcessed(data.progress.completedTracks);
                        }
                        setIsRunning(false);

                        break;

                    case 'error':
                        setMigrationStatus(`Migration failed: ${data.error}`);
                        setIsRunning(false);
                        break;
                }
            } catch (error) {
                console.error('Error parsing SSE data:', error);
            }
        };

        eventSource.onerror = (error) => {
            console.error('SSE error:', error);
            // Check if the connection is still open before closing
            if (eventSource.readyState !== EventSource.CLOSED) {
                console.log('Attempting to reconnect SSE in 3 seconds...');
                eventSource.close();
                
                // Attempt to reconnect after a delay
                setTimeout(() => {
                    if (user?.id) {
                        console.log('Reconnecting SSE for user:', user.id);
                        // This will trigger the useEffect to run again and create a new connection
                        window.location.reload();
                    }
                }, 3000);
            }
        };

        return () => {
            console.log('Closing SSE connection');
            eventSource.close();
        };
    }, [mode, user?.id]);

    // Sync processed count with actual UI state when not running
    useEffect(() => {
        if (!isRunning && sourceSpotifyPlaylists.length > 0) {
            const currentActualCount = sourceSpotifyPlaylists.reduce((total, playlist) => {
                return total + (playlist.tracks || []).filter((track: any) =>
                    (track.status === 'completed' || track.status === 'not_found') && track.selected !== false
                ).length;
            }, 0);

            if (currentActualCount !== processed) {
                setProcessed(currentActualCount);
            }
        }
    }, [sourceSpotifyPlaylists, isRunning, processed]);


    async function getCreds() {
        console.log(user);

        const creds = await axios.post("/api/getAppDetails", {
            userId: user?.id ?? ""
        });
        console.log(creds.data, "creds");
        if (creds.data.sourceCreds.clientId != "") {
            setIsSourceVerifed(true);
        }
        if (creds.data.targetCreds.clientId != "") {
            setIsTargetVerifed(true);
        }
        if (creds.data.sourceCredsYt.clientId != "") {
            setIsYtVerifed(true);
        }
        setSourceCreds(creds.data.sourceCreds);
        setTargetCreds(creds.data.targetCreds);
        setSourceYtCreds(creds.data.sourceCredsYt);
    }

    function TransferIcon() {
        return (
            <span className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-gradient-to-br from-sky-500 via-[var(--accent)] to-emerald-500 shadow-lg/50 animate-pulse">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="black" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12h9" />
                    <path d="M12 5l7 7-7 7" />
                </svg>
            </span>
        );
    }

    // Calculate total selected tracks from UI (handle both Spotify and YouTube sources)
    const totalSelectedTracks = useMemo(() => {
        if (mode === "spotify-to-spotify") {
            return sourceSpotifyPlaylists.reduce((total, playlist) => {
                return total + (playlist.tracks || []).filter((track: any) => track.selected !== false).length;
            }, 0);
        } else if (mode === "yt-to-spotify") {
            return sourceYtPlaylists.reduce((total, playlist) => {
                return total + (playlist.tracks || []).filter((track: any) => track.selected !== false).length;
            }, 0);
        }
        return 0;
    }, [sourceSpotifyPlaylists, sourceYtPlaylists, mode]);

    // Calculate actual processed count from UI state (completed + not_found)
    const actualProcessedCount = useMemo(() => {
        if (mode === "spotify-to-spotify") {
            return sourceSpotifyPlaylists.reduce((total, playlist) => {
                return total + (playlist.tracks || []).filter((track: any) =>
                    (track.status === 'completed' || track.status === 'not_found') && track.selected !== false
                ).length;
            }, 0);
        } else if (mode === "yt-to-spotify") {
            return sourceYtPlaylists.reduce((total, playlist) => {
                return total + (playlist.tracks || []).filter((track: any) =>
                    (track.status === 'completed' || track.status === 'not_found') && track.selected !== false
                ).length;
            }, 0);
        }
        return 0;
    }, [sourceSpotifyPlaylists, sourceYtPlaylists, mode]);

    // Use actual processed count for progress calculation, prioritizing UI state during migration
    const displayProcessed = isRunning ? Math.max(processed, actualProcessedCount) : actualProcessedCount;
    const displayTotal = Math.max(totalTracks, totalSelectedTracks);

    const percent = useMemo(() => displayTotal > 0 ? Math.round((displayProcessed / displayTotal) * 100) : 0, [displayProcessed, displayTotal]);

    // Check if there are any pending tracks across all playlists
    const hasPendingTracks = useMemo(() => {
        if (mode === "spotify-to-spotify") {
            return sourceSpotifyPlaylists.some(playlist =>
                (playlist.tracks || []).some((track: any) =>
                    track.status === 'pending' && track.selected !== false
                )
            );
        } else if (mode === "yt-to-spotify") {
            return sourceYtPlaylists.some(playlist =>
                (playlist.tracks || []).some((track: any) =>
                    track.status === 'pending' && track.selected !== false
                )
            );
        }
        return false;
    }, [sourceSpotifyPlaylists, sourceYtPlaylists, mode]);

    function isValidEmail(value: string) {
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
    }

    async function handleFetchPlaylists() {
        try {
            setIsFetchingPlaylists(true);
            const sourceCode = typeof window !== 'undefined' ? localStorage.getItem('spotifySourceCode') : null;
            const sourceCodeYt = typeof window !== 'undefined' ? localStorage.getItem('ytSourceCode') : null;
            if (mode === "spotify-to-spotify") {
                const res = await axios.post('/api/getUserSpotifyPlaylists', {
                    userId: user?.id ?? '',
                    code: sourceCode,
                });
                console.log(res.data, "res.data");
                //   const playlists = (res.data && (res.data.playlists || res.data.items)) || [];
                setSourceSpotifyPlaylists(res.data);
            }
            else if (mode === "yt-to-spotify") {
                const res = await axios.post('/api/getUserYtPlaylists', {
                    userId: user?.id ?? '',
                    code: sourceCodeYt,
                });
                console.log(res.data, "res.data");
                setSourceYtPlaylists(res.data);
            }
        } catch (err) {
            console.error('Failed to fetch playlists', err);
        } finally {
            setIsFetchingPlaylists(false);
        }
    }

    async function handleStartMigration() {
        try {
            setIsRunning(true);
            setProcessed(0);

            // Get selected playlists (excluding completed tracks) based on mode
            const sourcePlaylists = mode === "spotify-to-spotify" ? sourceSpotifyPlaylists : sourceYtPlaylists;
            const selectedPlaylists = sourcePlaylists.filter(playlist => {
                const selectedTracks = (playlist.tracks || []).filter((track: any) =>
                    track.selected !== false && track.status !== 'completed'
                );
                return selectedTracks.length > 0;
            });

            if (selectedPlaylists.length === 0) {
                alert('Please select at least one playlist with non-completed tracks to migrate.');
                setIsRunning(false);
                return;
            }

            const selectedPlaylistIds = selectedPlaylists.map(playlist => playlist.id);
            const calculatedTotalTracks = selectedPlaylists.reduce((sum, playlist) => {
                const selectedTracks = (playlist.tracks || []).filter((track: any) =>
                    track.selected !== false && track.status !== 'completed'
                );
                return sum + selectedTracks.length;
            }, 0);

            setTotalTracks(calculatedTotalTracks);

            // Get tokens from localStorage based on mode
            let sourceCode, targetCode, apiEndpoint: string;
            
            if (mode === "spotify-to-spotify") {
                sourceCode = typeof window !== 'undefined' ? localStorage.getItem('spotifySourceCode') : null;
                targetCode = typeof window !== 'undefined' ? localStorage.getItem('spotifyTargetCode') : null;
                apiEndpoint = '/api/migrateSpotifyPlaylists';
            } else if (mode === "yt-to-spotify") {
                sourceCode = typeof window !== 'undefined' ? localStorage.getItem('ytSourceCode') : null;
                targetCode = typeof window !== 'undefined' ? localStorage.getItem('spotifyTargetCode') : null;
                apiEndpoint = '/api/migrateYtPlaylists';
            } else {
                throw new Error('Invalid migration mode');
            }

            console.log(`Starting ${mode} migration of ${selectedPlaylistIds.length} playlists with ${calculatedTotalTracks} tracks...`);

            // Reset status for new migration
            setMigrationStatus('Initializing migration...');
            setCurrentPlaylistName('');
            setDetailedProgress(null);

            const response = await axios.post(apiEndpoint, {
                userId: user?.id ?? '',
                selectedPlaylistIds,
                sourceCode,
                targetCode
            });
            console.log('Migration API call completed:', response.data);

            // SSE will handle the actual completion updates
            // Just log the final API response for debugging
            if (!response.data.success) {
                setMigrationStatus('Migration failed: ' + (response.data.error || 'Unknown error'));
                setIsRunning(false);
                setProcessed(0);
                setTotalTracks(0);
            }

        } catch (error) {
            console.error('Migration failed:', error);
            setMigrationStatus('Migration failed. Please check the console for details.');
            setProcessed(0);
            setTotalTracks(0);
            setIsRunning(false);
        }
    }

    async function handleVerifyAndConnect() {
        if (!isValidEmail(sourceCreds.email) || !isValidEmail(targetCreds.email)) return;
        setIsLoadingConnect(true);
        try {
            const payload = {
                sourceCreds,
                targetCreds,
                mode,
                userId: user?.id ?? ""
            };
            await axios.post("/api/saveAppDetails", payload);
            if (localStorage) {
                localStorage.setItem('sourceCreds', JSON.stringify(sourceCreds));
                localStorage.setItem('targetCreds', JSON.stringify(targetCreds));
            }
            handleAuthentication("source");
        } catch (error) {
            console.error("Failed to save app details", error);
        }
    }

    async function handleVerifyAndConnectForYt() {
        console.log("handleVerifyAndConnectForYt");
        setIsLoadingConnect(true)
        try {
            const payload = {
                sourceCreds: sourceYtCreds,
                targetCreds: targetCreds,
                mode,
                userId: user?.id ?? ""
            };
            await axios.post("/api/saveAppDetails", payload);
            if (localStorage) {
                localStorage.setItem('sourceCreds', JSON.stringify(sourceYtCreds));
                localStorage.setItem('targetCreds', JSON.stringify(targetCreds));
            }
            // setIsLoadingConnect(true)
            // setIsYtVerifed(true)
            handleAuthenticationYt("source");
        } catch (error) {
            console.error("Failed to save app details", error);
        }
    }

    async function handleExpandPlaylist(playlist: MigrationPlaylist) {
        if (mode === "spotify-to-spotify") {
            setSourceSpotifyPlaylists((prev) => prev.map((p) => p.id === playlist.id ? { ...p, expanded: !p.expanded } : p));
        } else {
            setSourceYtPlaylists((prev) => prev.map((p) => p.id === playlist.id ? { ...p, expanded: !p.expanded } : p));
        }
        const isExpanding = !(playlist.expanded);
        if (isExpanding && (!playlist.tracks || playlist.tracks.length === 0)) {
            try {
                setLoadingPlaylistId(playlist.id ?? null);
                const sourceCode = typeof window !== 'undefined'
                    ? localStorage.getItem(mode === "spotify-to-spotify" ? 'spotifySourceCode' : 'ytSourceCode')
                    : null;
                const res = await axios.post(mode === "spotify-to-spotify" ? '/api/getUserSpotifyPlaylists' : '/api/getUserYtPlaylists', {
                    userId: user?.id ?? '',
                    code: sourceCode,
                    playlistId: playlist.id,
                });
                const tracks = (res.data && (res.data.tracks || res.data.items)) || [];
                const normalized: MigrationTrack[] = tracks.map((t: any) => ({
                    id: t.id || t.track?.id || t.uri || Math.random().toString(36).slice(2),
                    name: t.name || t.track?.name || t.title || 'Unknown track',
                    uri: t.uri || t.track?.uri || '',
                    trackUrl: t.trackUrl || t.external_urls?.spotify || t.track?.external_urls?.spotify || '',
                    artists: t.artists || t.track?.artists || [],
                    artist: t.artist,
                    thumbnail: t.thumbnail || t.images?.[0]?.url || t.album?.images?.[0]?.url,
                    selected: t.selected ?? true,
                    status: normalizeTrackStatus(t.status),
                    sourceYtArtistName: t.sourceYtArtistName,
                    targetTrackName: t.targetTrackName,
                    targetTrackUrl: t.targetTrackUrl,
                    targetTrackArtists: t.targetTrackArtists,
                    targetTrackAlbum: t.targetTrackAlbum,
                    targetTrackThumbnail: t.targetTrackThumbnail,
                    searchQuery: t.searchQuery,
                    matchConfidence: t.matchConfidence,
                }));
                if (mode === "spotify-to-spotify") {
                    setSourceSpotifyPlaylists((prev) => prev.map((p) => p.id === playlist.id ? { ...p, tracks: normalized } : p));
                } else {
                    setSourceYtPlaylists((prev) => prev.map((p) => p.id === playlist.id ? { ...p, tracks: normalized } : p));
                }
            } catch (e) {
                console.error('Failed to load tracks', e);
            } finally {
                setLoadingPlaylistId(null);
            }
        }
    }

    function handleToggleTrack(playlistId: any, trackId: any, checked: boolean) {
        if (mode === "spotify-to-spotify") {
            setSourceSpotifyPlaylists((prev) => prev.map((p) => {
            if (p.id !== playlistId) return p;
            const tracks = (p.tracks || []).map((t: any) => t.id === trackId ? { ...t, selected: checked } : t);
            return { ...p, tracks };
        }));
        } else {
            setSourceYtPlaylists((prev) => prev.map((p) => {
                if (p.id !== playlistId) return p;
                const tracks = (p.tracks || []).map((t: any) => t.id === trackId ? { ...t, selected: checked } : t);
                return { ...p, tracks };
            }));
        }
    }

    function handleToggleAllInPlaylist(playlistId: any, checked: boolean) {
        if (mode === "spotify-to-spotify") {
            setSourceSpotifyPlaylists((prev) => prev.map((p) => {
            if (p.id !== playlistId) return p;
            const tracks = (p.tracks || []).map((t: any) => {
                // Don't change selection for completed tracks
                if (t.status === 'completed') {
                    return { ...t, selected: false };
                }
                return { ...t, selected: checked };
            });
            return { ...p, tracks };
        }));
        } else {
            setSourceYtPlaylists((prev) => prev.map((p) => {
                if (p.id !== playlistId) return p;
                const tracks = (p.tracks || []).map((t: any) => {
                    return { ...t, selected: checked };
                });
                return { ...p, tracks };
            }));
        }
    }

    function handleUnselectAll() {
        if (mode === "spotify-to-spotify") {
            setSourceSpotifyPlaylists((prev) => prev.map((p) => ({
                ...p,
                tracks: (p.tracks || []).map((t: any) => ({ ...t, selected: false }))
            })));
        } else {
            setSourceYtPlaylists((prev) => prev.map((p) => ({
                ...p,
                tracks: (p.tracks || []).map((t: any) => ({ ...t, selected: false }))
            })));
        }
    }

    function handleSelectAll() {
        if (mode === "spotify-to-spotify") {
        setSourceSpotifyPlaylists((prev) => prev.map((p) => ({
            ...p,
            tracks: (p.tracks || []).map((t: any) => ({ ...t, selected: true }))
        })));
        } else {
            setSourceYtPlaylists((prev) => prev.map((p) => ({
                ...p,
                tracks: (p.tracks || []).map((t: any) => ({ ...t, selected: true }))
            })));
        }
    }

    const anySelected = useMemo(() => {
        if (mode === "spotify-to-spotify") {
            return sourceSpotifyPlaylists.some((p) => (p.tracks || []).some((t: any) => t.selected !== false));
        } else if (mode === "yt-to-spotify") {
            return sourceYtPlaylists.some((p) => (p.tracks || []).some((t: any) => t.selected !== false));
        }
        return false;
    }, [sourceSpotifyPlaylists, sourceYtPlaylists, mode]);

    const handleAuthentication = (which: "source" | "target") => {
        try {
            const clientId = which === "source" ? sourceCreds.clientId : targetCreds.clientId;
            const authUrl = `https://accounts.spotify.com/authorize?client_id=${clientId}&response_type=code&redirect_uri=${process.env.NEXT_PUBLIC_REDIRECTURI}&scope=${encodeURIComponent(scopes.join(' '))}&state=${which}&show_dialog=true`;

            const authWindow = window.open(authUrl, "oauth_popup", "width=600,height=700");

            const handleMessage = async (event: any) => {
                if (event.origin !== window.location.origin) return; // Security check
                const { token, error, which: returnedWhich } = event.data || {};
                if (returnedWhich && returnedWhich !== which) return;
                if (error) {
                    window.removeEventListener("message", handleMessage);
                    if (authWindow && !authWindow.closed) authWindow.close();
                    if (which === "target") setIsLoadingConnect(false);
                    return;
                }
                if (!token) return;
                try {
                    if (which === "source") {
                        localStorage.setItem('spotifySourceCode', token);
                        setIsSourceVerifed(true);
                    } else {
                        localStorage.setItem('spotifyTargetCode', token);
                        setIsTargetVerifed(true);
                    }
                } finally {
                    window.removeEventListener("message", handleMessage);
                    try {
                        if (authWindow && !authWindow.closed) authWindow.close();
                    } catch (e) {
                        // Ignore COOP policy errors when checking window.closed
                        console.warn('Could not check window.closed due to COOP policy');
                        if (authWindow) {
                            try {
                                authWindow.close();
                            } catch (closeError) {
                                console.warn('Could not close auth window:', closeError);
                            }
                        }
                    }
                    window.focus();
                    if (which === "source") {
                        setTimeout(() => handleAuthentication("target"), 200);
                    } else {
                        setIsLoadingConnect(false);
                    }
                }
            };

            window.addEventListener("message", handleMessage);
            return "Success"
        } catch (error) {
            console.log(error);
            return "Error"
        }
    }

    const handleAuthenticationYt = (which: "source" | "target") => {
        try {
            const authUrl = "https://accounts.google.com/o/oauth2/v2/auth"
            const params = new URLSearchParams({
                response_type: "code",
                client_id: sourceYtCreds?.clientId ?? "",
                redirect_uri: process.env.NEXT_PUBLIC_YT_REDIRECTURI ?? "",
                scope: "https://www.googleapis.com/auth/youtube.readonly",
                access_type: "offline",
                prompt: "consent",
                state: which
            });
            const authWindow = window.open(`${authUrl}?${params.toString()}`, "oauth_popup", "width=600,height=700");
            const handleMessage = async (event: any) => {
                if (event.origin !== window.location.origin) return; // Security check
                const { token, error, which: returnedWhich } = event.data || {};
                if (returnedWhich && returnedWhich !== which) return;
                if (error) {
                    window.removeEventListener("message", handleMessage);
                    if (authWindow && !authWindow.closed) authWindow.close();
                    if (which === "target") setIsLoadingConnect(false);
                    return;
                }
                if (!token) return;
                try {
                    if (which === "source") {
                        localStorage.setItem('ytSourceCode', token);
                        setIsYtVerifed(true);
                    } else {
                        localStorage.setItem('spotifyTargetCode', token);
                        setIsTargetVerifed(true);
                    }
                } finally {
                    console.log("ln543");
                    window.removeEventListener("message", handleMessage);
                    console.log("ln545");
                    try {
                        if (authWindow && !authWindow.closed) { 
                            console.log("inside IF"); 
                            authWindow.close(); 
                        } else { 
                            console.log("inside ELSE"); 
                        }
                    } catch (e) {
                        // Ignore COOP policy errors when checking window.closed
                        console.warn('Could not check window.closed due to COOP policy');
                        if (authWindow) {
                            try {
                                authWindow.close();
                            } catch (closeError) {
                                console.warn('Could not close auth window:', closeError);
                            }
                        }
                    }
                    console.log("ln547");
                    window.focus();
                    if (which === "source" && (localStorage && !localStorage.getItem('spotifyTargetCode'))) {
                        setTimeout(() => handleAuthentication("target"), 200);
                    } else {
                        setIsLoadingConnect(false);
                    }
                }
            };
            window.addEventListener("message", handleMessage);
            return "Success";
        } catch (error) {
            console.log(error);
        }
    }


    return (
        <div className="mx-auto max-w-3xl">
            {/* Toggle */}
            <div className="flex justify-center">
                <div className="inline-flex items-center rounded-lg border border-white/10 bg-white/5 p-1">
                    <button
                        className={`inline-flex items-center gap-2 px-3 py-1.5 text-sm rounded-md transition-colors ${mode === "spotify-to-spotify" ? "bg-[var(--accent)] text-black font-semibold" : "hover:bg-white/10"}`}
                        onClick={() => {setMode("spotify-to-spotify"); setSourceSpotifyPlaylists([]); setSourceYtPlaylists([]);}}
                        aria-pressed={mode === "spotify-to-spotify"}
                    >
                        <img src="https://tunemymusic.com/images/platformsLogo/Spotify.svg" alt="Spotify" className="block w-4 h-4" />
                        <span>Spotify → Spotify</span>
                    </button>
                    <button
                        className={`ml-1 inline-flex items-center gap-2 px-3 py-1.5 text-sm rounded-md transition-colors ${mode === "yt-to-spotify" ? "bg-[var(--accent)] text-black font-semibold" : "hover:bg-white/10"}`}
                        onClick={() => {setMode("yt-to-spotify"); setSourceSpotifyPlaylists([]); setSourceYtPlaylists([]);}}
                        aria-pressed={mode === "yt-to-spotify"}
                    >
                        <img src="https://tunemymusic.com/images/platformsLogo/YouTubeMediaConnect.svg" alt="YouTube" className="block w-3 h-3" />
                        <span>YouTube → Spotify</span>
                    </button>
                </div>
            </div>

            {mode == "spotify-to-spotify" ? <>
                {/* Header */}
                <div className="mt-8 grid place-items-center text-center gap-3">
                    <div className="flex items-center gap-6 text-5xl">
                        <span>
                            <img src={mode === "spotify-to-spotify" ? "https://tunemymusic.com/images/platformsLogo/Spotify.svg" : "https://tunemymusic.com/images/platformsLogo/YouTubeMediaConnect.svg"} alt="Spotify" className="w-15 h-15" />
                        </span>
                        <TransferIcon />
                        <span className="text-red-500">
                            <img src="https://tunemymusic.com/images/platformsLogo/Spotify.svg" alt="Spotify" className="w-15 h-15" />
                        </span>
                    </div>
                    <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight">Transferring your music</h1>
                    <p className="text-sm sm:text-base text-zinc-300/90">Lay back while we transfer your music</p>
                </div>

                {/* Premium banner */}
                <div className="mt-8 rounded-2xl bg-purple-600 text-white px-4 py-3 flex items-center justify-between">
                    <span className="text-sm sm:text-base">Hi {user?.username}, Help keep transfers free by supporting development.</span>
                    <button onClick={() => router.push("/donate")} className="rounded-full bg-white/90 text-black text-sm font-semibold px-4 py-1.5 hover:bg-white">$ Donate</button>
                </div>

                {/* Progress card */}
                <div className="mt-3 rounded-2xl border border-white/10 bg-zinc-900/70 overflow-hidden">
                    <div className="px-4 py-3 text-center text-sm sm:text-base">
                        Processed: {displayProcessed} out of {displayTotal} tracks
                    </div>

                    {/* Detailed Progress */}
                    {detailedProgress && (
                        <div className="px-4 pb-2 text-center text-xs text-zinc-400">
                            Playlist {detailedProgress.currentPlaylist}/{detailedProgress.totalPlaylists}
                            {currentPlaylistName && (
                                <div className="text-[var(--accent)] mt-1">Current: {currentPlaylistName}</div>
                            )}
                        </div>
                    )}

                    <div className="px-4 pb-4">
                        <div className="h-2 w-full rounded-full bg-white/15">
                            <div className="h-2 rounded-full bg-[var(--accent)] transition-all duration-300" style={{ width: `${percent}%` }} />
                        </div>
                    </div>

                    {/* Status Message */}
                    {migrationStatus && (
                        <div className="px-4 pb-3 text-center text-xs text-zinc-300">
                            {migrationStatus}
                        </div>
                    )}
                </div>

                {/* Sections list or connect button */}
                <div className="mt-6 space-y-4">
                    {isSourceVerifed && isTargetVerifed ? (
                        <>
                            <div className="flex items-center justify-between">
                                <div className="text-sm text-zinc-300/90">Playlists from your source account</div>
                                {anySelected ? (
                                    <button onClick={handleUnselectAll} className="text-xs rounded-md border border-white/10 px-3 py-1 hover:border-[var(--accent)]">Unselect all</button>
                                ) : (
                                    <button onClick={handleSelectAll} className="text-xs rounded-md border border-white/10 px-3 py-1 hover:border-[var(--accent)]">Select all</button>
                                )}
                            </div>
                            {sourceSpotifyPlaylists.map((playlist) => (
                                <PlaylistRow
                                    key={playlist.id || playlist.name}
                                    mode={mode}
                                    playlist={playlist}
                                    loading={loadingPlaylistId === (playlist.id ?? null)}
                                    onExpand={() => handleExpandPlaylist(playlist)}
                                    onToggleTrack={(trackId: any, checked: boolean) => handleToggleTrack(playlist.id, trackId, checked)}
                                    onToggleAll={(checked: boolean) => handleToggleAllInPlaylist(playlist.id, checked)}
                                />
                            ))}
                            {sourceSpotifyPlaylists.length == 0 && (
                                <div className="rounded-xl border border-white/10 bg-black/30 p-6 text-center">
                                    <div className="mx-auto mb-3 h-12 w-12 rounded-full bg-[var(--accent)]/15 grid place-items-center text-[var(--accent)] text-xl">🎶</div>
                                    <h3 className="text-lg font-semibold">No playlists yet</h3>
                                    <p className="mt-1 text-sm text-zinc-300/90">Fetch your playlists from the connected source account.</p>
                                    <div className="mt-4 flex justify-center">
                                        <button className="inline-flex items-center gap-2 rounded-md bg-[var(--accent)] px-4 py-2 text-black font-semibold hover:brightness-95 disabled:opacity-60" onClick={handleFetchPlaylists} disabled={isFetchingPlaylists}>
                                            {isFetchingPlaylists && <span className="inline-block h-4 w-4 rounded-full border-2 border-black/50 border-t-black animate-spin" />}
                                            Get My Playlists
                                        </button>
                                    </div>
                                </div>
                            )}
                            {/* <ItemRow icon="💚" title="Favorite Songs" selected={Math.min(259, processed)} total={259} delta={+259} />
                        <ItemRow icon="📀" title="Favorite Albums" selected={Math.min(6, Math.floor(processed / 50))} total={6} /> */}
                            {/* <div className="rounded-xl border border-white/10">
                            <div className="px-4 py-3 text-sm text-zinc-300/90">Playlists (10)</div>
                            <div className="border-t border-white/10 px-4 py-3 flex items-center justify-between">
                                <div className="flex items-center gap-3">
                                    <div className="h-12 w-12 rounded-lg bg-white/5" />
                                    <div>
                                        <div className="text-sm font-medium">Vijay Antony Vibesss 🔥</div>
                                        <div className="text-xs text-zinc-400">42 tracks</div>
                                    </div>
                                </div>
                                <span className="text-[var(--accent)] text-sm font-semibold">+42</span>
                            </div>
                        </div> */}
                        </>
                    ) : (
                        <div className="rounded-xl border border-white/10 bg-black/30 p-5 text-center">
                            <div className="text-sm sm:text-base text-zinc-300/90">
                                Connect your YouTube and Spotify to begin the transfer.
                            </div>
                            <div className="mt-4 grid gap-3 sm:grid-cols-2 text-left">
                                <div className="grid gap-1.5">
                                    <label className="text-xs text-zinc-300/90" htmlFor="sourceEmail">Source Client Id</label>
                                    <input
                                        id="sourceClientId"
                                        type="text"
                                        value={sourceCreds.clientId}
                                        onChange={(e) => setSourceCreds({ ...sourceCreds, clientId: e.target.value })}
                                        placeholder="xxxx-yyyy"
                                        className="rounded-md border border-white/10 bg-black/40 px-3 py-2 outline-none focus:border-[var(--accent)]"
                                    />
                                    {/* {!isValidEmail(sourceCreds.email) && sourceCreds.email.length > 0 && (
                                    <span className="text-xs text-red-400">Enter a valid email</span>
                                )} */}
                                    <label className="text-xs text-zinc-300/90" htmlFor="sourceEmail">Source Client Secret</label>
                                    <input
                                        id="sourceClientSecret"
                                        type="text"
                                        value={sourceCreds.clientSecret}
                                        onChange={(e) => setSourceCreds({ ...sourceCreds, clientSecret: e.target.value })}
                                        placeholder="xxxx-yyyy"
                                        className="rounded-md border border-white/10 bg-black/40 px-3 py-2 outline-none focus:border-[var(--accent)]"
                                    />
                                    {/* {!isValidEmail(sourceCreds.email) && sourceCreds.email.length > 0 && (
                                    <span className="text-xs text-red-400">Enter a valid email</span>
                                )} */}
                                    <label className="text-xs text-zinc-300/90" htmlFor="sourceEmail">Source email</label>
                                    <input
                                        id="sourceEmail"
                                        type="email"
                                        value={sourceCreds.email}
                                        onChange={(e) => setSourceCreds({ ...sourceCreds, email: e.target.value })}
                                        placeholder="source@example.com"
                                        className="rounded-md border border-white/10 bg-black/40 px-3 py-2 outline-none focus:border-[var(--accent)]"
                                    />
                                    {!isValidEmail(sourceCreds.email) && sourceCreds.email.length > 0 && (
                                        <span className="text-xs text-red-400">Enter a valid email</span>
                                    )}
                                </div>
                                <div className="grid gap-2">
                                    <label className="text-xs text-zinc-300/90" htmlFor="targetEmail">Target Client Id</label>
                                    <input
                                        id="targetClientId"
                                        type="text"
                                        value={targetCreds.clientId}
                                        onChange={(e) => setTargetCreds({ ...targetCreds, clientId: e.target.value })}
                                        placeholder="xxxx-yyyy"
                                        className="rounded-md border border-white/10 bg-black/40 px-3 py-2 outline-none focus:border-[var(--accent)]"
                                    />
                                    {/* {!isValidEmail(targetCreds.clientId) && targetCreds.clientId.length > 0 && (
                                    <span className="text-xs text-red-400">Enter a valid email</span>
                                )} */}
                                    <label className="text-xs text-zinc-300/90" htmlFor="targetEmail">Target Client Secret</label>
                                    <input
                                        id="targetClientSecret"
                                        type="text"
                                        value={targetCreds.clientSecret}
                                        onChange={(e) => setTargetCreds({ ...targetCreds, clientSecret: e.target.value })}
                                        placeholder="xxxx-yyyy"
                                        className="rounded-md border border-white/10 bg-black/40 px-3 py-2 outline-none focus:border-[var(--accent)]"
                                    />
                                    {/* {!isValidEmail(targetCreds.clientSecret) && targetCreds.clientSecret.length > 0 && (
                                    <span className="text-xs text-red-400">Enter a valid email</span>
                                )} */}
                                    <label className="text-xs text-zinc-300/90" htmlFor="targetEmail">Target email</label>
                                    <input
                                        id="targetEmail"
                                        type="email"
                                        value={targetCreds.email}
                                        onChange={(e) => setTargetCreds({ ...targetCreds, email: e.target.value })}
                                        placeholder="target@example.com"
                                        className="rounded-md border border-white/10 bg-black/40 px-3 py-2 outline-none focus:border-[var(--accent)]"
                                    />
                                    {!isValidEmail(targetCreds.email) && targetCreds.email.length > 0 && (
                                        <span className="text-xs text-red-400">Enter a valid email</span>
                                    )}
                                </div>
                            </div>
                            <button
                                className="mt-4 inline-flex items-center justify-center gap-2 rounded-md bg-[var(--accent)] px-4 py-2 text-black font-semibold hover:brightness-95 disabled:opacity-60 disabled:cursor-not-allowed"
                                onClick={() => { handleVerifyAndConnect() }}
                                disabled={!isValidEmail(sourceCreds.email) || !isValidEmail(targetCreds.email) || isLoadingConnect || sourceCreds.clientId.length === 0 || sourceCreds.clientSecret.length === 0 || targetCreds.clientId.length === 0 || targetCreds.clientSecret.length === 0}
                            >
                                {isLoadingConnect && (
                                    <span className="inline-block h-4 w-4 rounded-full border-2 border-black/50 border-t-black animate-spin" />
                                )}
                                Verify & Connect
                            </button>
                        </div>
                    )}
                </div>

                {/* Actions */}
                <div className="mt-6 flex flex-wrap items-center gap-3">
                    {!isRunning && hasPendingTracks && (
                        <button
                            className="rounded-md bg-[var(--accent)] px-4 py-2 text-black font-semibold hover:brightness-95 disabled:opacity-60 disabled:cursor-not-allowed"
                            onClick={handleStartMigration}
                            disabled={sourceSpotifyPlaylists.length === 0}
                            title={sourceSpotifyPlaylists.length === 0 ? "Please fetch playlists first" : "Start migrating selected playlists"}
                        >
                            Start Transfer
                        </button>
                    )}
                    {!isRunning && !hasPendingTracks && sourceSpotifyPlaylists.length > 0 && (
                        <div className="text-sm text-emerald-400 font-medium">
                            ✅ All selected tracks have been migrated!
                        </div>
                    )}
                    {isRunning && (
                        <button className="rounded-md bg-[var(--accent)] px-4 py-2 text-black font-semibold opacity-75 cursor-not-allowed" disabled>
                            <span className="inline-block h-4 w-4 rounded-full border-2 border-black/50 border-t-black animate-spin mr-2" />
                            Transferring...
                        </button>
                    )}
                    {!isRunning && !hasPendingTracks && sourceSpotifyPlaylists.length > 0 && (
                        <button
                            className="rounded-md border border-white/10 px-4 py-2 text-sm hover:border-[var(--accent)]"
                            onClick={() => {
                                setProcessed(0);
                                setTotalTracks(0);
                                setIsRunning(false);
                                setMigrationStatus('');
                                setCurrentPlaylistName('');
                                setDetailedProgress(null);
                            }}
                        >
                            Reset Progress
                        </button>
                    )}
                </div>
            </> :
                <>
                    {/* Header */}
                    <div className="mt-8 grid place-items-center text-center gap-3">
                        <div className="flex items-center gap-6 text-5xl">
                            <span>
                                {/* <h1>HIIII</h1> */}
                                <img src="https://tunemymusic.com/images/platformsLogo/YouTubeMediaConnect.svg" alt="Spotify" className="w-15 h-15" />
                            </span>
                            <TransferIcon />
                            <span className="text-red-500">
                                <img src="https://tunemymusic.com/images/platformsLogo/Spotify.svg" alt="Spotify" className="w-15 h-15" />
                            </span>
                        </div>
                        <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight">Transferring your music</h1>
                        <p className="text-sm sm:text-base text-zinc-300/90">Lay back while we transfer your music</p>
                    </div>

                    {/* Premium banner */}
                    <div className="mt-8 rounded-2xl bg-purple-600 text-white px-4 py-3 flex items-center justify-between">
                        <span className="text-sm sm:text-base">Hi {user?.username}, Help keep transfers free by supporting development.</span>
                        <button onClick={() => router.push("/donate")} className="rounded-full bg-white/90 text-black text-sm font-semibold px-4 py-1.5 hover:bg-white">$ Donate</button>
                    </div>

                    {/* Progress card */}
                    <div className="mt-3 rounded-2xl border border-white/10 bg-zinc-900/70 overflow-hidden">
                        <div className="px-4 py-3 text-center text-sm sm:text-base">
                            Processed: {displayProcessed} out of {displayTotal} tracks
                        </div>

                        {/* Detailed Progress */}
                        {detailedProgress && (
                            <div className="px-4 pb-2 text-center text-xs text-zinc-400">
                                Playlist {detailedProgress.currentPlaylist}/{detailedProgress.totalPlaylists}
                                {currentPlaylistName && (
                                    <div className="text-[var(--accent)] mt-1">Current: {currentPlaylistName}</div>
                                )}
                            </div>
                        )}

                        <div className="px-4 pb-4">
                            <div className="h-2 w-full rounded-full bg-white/15">
                                <div className="h-2 rounded-full bg-[var(--accent)] transition-all duration-300" style={{ width: `${percent}%` }} />
                            </div>
                        </div>

                        {/* Status Message */}
                        {migrationStatus && (
                            <div className="px-4 pb-3 text-center text-xs text-zinc-300">
                                {migrationStatus}
                            </div>
                        )}
                    </div>

                    {/* Sections list or connect button */}
                    <div className="mt-6 space-y-4">
                        {isYtVerifed && isTargetVerifed ? (
                            <>
                                <div className="flex items-center justify-between">
                                    <div className="text-sm text-zinc-300/90">Playlists from your source account</div>
                                    {anySelected ? (
                                        <button onClick={handleUnselectAll} className="text-xs rounded-md border border-white/10 px-3 py-1 hover:border-[var(--accent)]">Unselect all</button>
                                    ) : (
                                        <button onClick={handleSelectAll} className="text-xs rounded-md border border-white/10 px-3 py-1 hover:border-[var(--accent)]">Select all</button>
                                    )}
                                </div>
                                {sourceYtPlaylists.map((playlist) => (
                                    <PlaylistRow
                                        key={playlist.id || playlist.name}
                                        mode={mode}
                                        playlist={playlist}
                                        loading={loadingPlaylistId === (playlist.id ?? null)}
                                        onExpand={() => handleExpandPlaylist(playlist)}
                                        onToggleTrack={(trackId: any, checked: boolean) => handleToggleTrack(playlist.id, trackId, checked)}
                                        onToggleAll={(checked: boolean) => handleToggleAllInPlaylist(playlist.id, checked)}
                                    />
                                ))}
                                {sourceYtPlaylists.length == 0 && (
                                    <div className="rounded-xl border border-white/10 bg-black/30 p-6 text-center">
                                        <div className="mx-auto mb-3 h-12 w-12 rounded-full bg-[var(--accent)]/15 grid place-items-center text-[var(--accent)] text-xl">🎶</div>
                                        <h3 className="text-lg font-semibold">No playlists yet</h3>
                                        <p className="mt-1 text-sm text-zinc-300/90">Fetch your playlists from the connected source account.</p>
                                        <div className="mt-4 flex justify-center">
                                            <button className="inline-flex items-center gap-2 rounded-md bg-[var(--accent)] px-4 py-2 text-black font-semibold hover:brightness-95 disabled:opacity-60" onClick={handleFetchPlaylists} disabled={isFetchingPlaylists}>
                                                {isFetchingPlaylists && <span className="inline-block h-4 w-4 rounded-full border-2 border-black/50 border-t-black animate-spin" />}
                                                Get My Playlists
                                            </button>
                                        </div>
                                    </div>
                                )}
                                {/* <ItemRow icon="💚" title="Favorite Songs" selected={Math.min(259, processed)} total={259} delta={+259} />
                        <ItemRow icon="📀" title="Favorite Albums" selected={Math.min(6, Math.floor(processed / 50))} total={6} /> */}
                                {/* <div className="rounded-xl border border-white/10">
                            <div className="px-4 py-3 text-sm text-zinc-300/90">Playlists (10)</div>
                            <div className="border-t border-white/10 px-4 py-3 flex items-center justify-between">
                                <div className="flex items-center gap-3">
                                    <div className="h-12 w-12 rounded-lg bg-white/5" />
                                    <div>
                                        <div className="text-sm font-medium">Vijay Antony Vibesss 🔥</div>
                                        <div className="text-xs text-zinc-400">42 tracks</div>
                                    </div>
                                </div>
                                <span className="text-[var(--accent)] text-sm font-semibold">+42</span>
                            </div>
                        </div> */}
                            </>
                        ) : (
                            <div className="rounded-xl border border-white/10 bg-black/30 p-5 text-center">
                                <div className="text-sm sm:text-base text-zinc-300/90">
                                    Connect your {mode === "yt-to-spotify" ? "YouTube" : "Spotify (source)"} and Spotify to begin the transfer.
                                </div>
                                <div className="mt-4 grid gap-3 sm:grid-cols-2 text-left">
                                    <div className="grid gap-1.5">
                                        <label className="text-xs text-zinc-300/90" htmlFor="sourceEmail">Source Client Id</label>
                                        <input
                                            id="sourceYtClientId"
                                            type="text"
                                            value={sourceYtCreds.clientId}
                                            onChange={(e) => setSourceYtCreds({ ...sourceYtCreds, clientId: e.target.value })}
                                            placeholder="xxxx-yyyy"
                                            className="rounded-md border border-white/10 bg-black/40 px-3 py-2 outline-none focus:border-[var(--accent)]"
                                        />
                                        {/* {!isValidEmail(sourceCreds.email) && sourceCreds.email.length > 0 && (
                                    <span className="text-xs text-red-400">Enter a valid email</span>
                                )} */}
                                        <label className="text-xs text-zinc-300/90" htmlFor="sourceEmail">Source Client Secret</label>
                                        <input
                                            id="sourceYtClientSecret"
                                            type="text"
                                            value={sourceYtCreds.clientSecret}
                                            onChange={(e) => setSourceYtCreds({ ...sourceYtCreds, clientSecret: e.target.value })}
                                            placeholder="xxxx-yyyy"
                                            className="rounded-md border border-white/10 bg-black/40 px-3 py-2 outline-none focus:border-[var(--accent)]"
                                        />
                                        {/* {!isValidEmail(sourceCreds.email) && sourceCreds.email.length > 0 && (
                                    <span className="text-xs text-red-400">Enter a valid email</span>
                                )} */}
                                        <label className="text-xs text-zinc-300/90" htmlFor="sourceEmail">Source email</label>
                                        <input
                                            id="sourceEmail"
                                            type="email"
                                            value={sourceYtCreds.email}
                                            onChange={(e) => setSourceYtCreds({ ...sourceYtCreds, email: e.target.value })}
                                            placeholder="source@example.com"
                                            className="rounded-md border border-white/10 bg-black/40 px-3 py-2 outline-none focus:border-[var(--accent)]"
                                        />
                                        {!isValidEmail(sourceYtCreds.email) && sourceYtCreds.email.length > 0 && (
                                            <span className="text-xs text-red-400">Enter a valid email</span>
                                        )}
                                    </div>
                                    <div className="grid gap-2">
                                        <label className="text-xs text-zinc-300/90" htmlFor="targetEmail">Target Client Id</label>
                                        <input
                                            id="targetClientId"
                                            type="text"
                                            value={targetCreds.clientId}
                                            onChange={(e) => setTargetCreds({ ...targetCreds, clientId: e.target.value })}
                                            placeholder="xxxx-yyyy"
                                            className="rounded-md border border-white/10 bg-black/40 px-3 py-2 outline-none focus:border-[var(--accent)]"
                                        />
                                        {/* {!isValidEmail(targetCreds.clientId) && targetCreds.clientId.length > 0 && (
                                    <span className="text-xs text-red-400">Enter a valid email</span>
                                )} */}
                                        <label className="text-xs text-zinc-300/90" htmlFor="targetEmail">Target Client Secret</label>
                                        <input
                                            id="targetClientSecret"
                                            type="text"
                                            value={targetCreds.clientSecret}
                                            onChange={(e) => setTargetCreds({ ...targetCreds, clientSecret: e.target.value })}
                                            placeholder="xxxx-yyyy"
                                            className="rounded-md border border-white/10 bg-black/40 px-3 py-2 outline-none focus:border-[var(--accent)]"
                                        />
                                        {/* {!isValidEmail(targetCreds.clientSecret) && targetCreds.clientSecret.length > 0 && (
                                    <span className="text-xs text-red-400">Enter a valid email</span>
                                )} */}
                                        <label className="text-xs text-zinc-300/90" htmlFor="targetEmail">Target email</label>
                                        <input
                                            id="targetEmail"
                                            type="email"
                                            value={targetCreds.email}
                                            onChange={(e) => setTargetCreds({ ...targetCreds, email: e.target.value })}
                                            placeholder="target@example.com"
                                            className="rounded-md border border-white/10 bg-black/40 px-3 py-2 outline-none focus:border-[var(--accent)]"
                                        />
                                        {!isValidEmail(targetCreds.email) && targetCreds.email.length > 0 && (
                                            <span className="text-xs text-red-400">Enter a valid email</span>
                                        )}
                                    </div>
                                </div>
                                <button
                                    className="mt-4 inline-flex items-center justify-center gap-2 rounded-md bg-[var(--accent)] px-4 py-2 text-black font-semibold hover:brightness-95 disabled:opacity-60 disabled:cursor-not-allowed"
                                    onClick={() => { handleVerifyAndConnectForYt() }}
                                    disabled={!isValidEmail(sourceYtCreds.email) || !isValidEmail(targetCreds.email) || isLoadingConnect || sourceYtCreds.clientId.length === 0 || sourceYtCreds.clientSecret.length === 0 || targetCreds.clientId.length === 0 || targetCreds.clientSecret.length === 0}
                                >
                                    {isLoadingConnect && (
                                        <span className="inline-block h-4 w-4 rounded-full border-2 border-black/50 border-t-black animate-spin" />
                                    )}
                                    Verify & Connect
                                </button>
                            </div>
                        )}
                    </div>

                    {/* Actions */}
                    <div className="mt-6 flex flex-wrap items-center gap-3">
                        {!isRunning && hasPendingTracks && (
                            <button
                                className="rounded-md bg-[var(--accent)] px-4 py-2 text-black font-semibold hover:brightness-95 disabled:opacity-60 disabled:cursor-not-allowed"
                                onClick={handleStartMigration}
                                disabled={sourceYtPlaylists.length === 0}
                                title={sourceYtPlaylists.length === 0 ? "Please fetch playlists first" : "Start migrating selected playlists"}
                            >
                                Start Transfer
                            </button>
                        )}
                        {!isRunning && !hasPendingTracks && sourceYtPlaylists.length > 0 && (
                            <div className="text-sm text-emerald-400 font-medium">
                                ✅ All selected tracks have been migrated!
                            </div>
                        )}
                        {isRunning && (
                            <button className="rounded-md bg-[var(--accent)] px-4 py-2 text-black font-semibold opacity-75 cursor-not-allowed" disabled>
                                <span className="inline-block h-4 w-4 rounded-full border-2 border-black/50 border-t-black animate-spin mr-2" />
                                Transferring...
                            </button>
                        )}
                        {!isRunning && !hasPendingTracks && sourceYtPlaylists.length > 0 && (
                            <button
                                className="rounded-md border border-white/10 px-4 py-2 text-sm hover:border-[var(--accent)]"
                                onClick={() => {
                                    setProcessed(0);
                                    setTotalTracks(0);
                                    setIsRunning(false);
                                    setMigrationStatus('');
                                    setCurrentPlaylistName('');
                                    setDetailedProgress(null);
                                }}
                            >
                                Reset Progress
                            </button>
                        )}
                    </div>
                </>}
        </div>
    );
}

function PlaylistRow({ mode, playlist, loading, onExpand, onToggleTrack, onToggleAll }: { mode: Mode; playlist: MigrationPlaylist; loading: boolean; onExpand: () => void; onToggleTrack: (trackId: string, checked: boolean) => void; onToggleAll: (checked: boolean) => void; }) {
    // Filter out completed tracks from counting
    const availableTracks = (playlist.tracks || []).filter((t) => t.status !== 'completed');
    const selectedCount = availableTracks.filter((t) => t.selected !== false).length;
    const completedCount = (playlist.tracks || []).filter((t) => t.status === 'completed').length;
    const total = availableTracks.length;
    const ratio = total > 0 ? Math.min(100, Math.round((selectedCount / total) * 100)) : 0;
    return (
        <div className="rounded-xl border border-white/10 bg-black/30">
            <button onClick={onExpand} className="w-full p-3 text-left">
                <div className="flex items-center gap-4">
                    <div className="h-14 w-14 grid place-items-center rounded-xl bg-white/5 text-xl overflow-hidden">
                        {playlist.thumbnail ? <img src={playlist.thumbnail} alt="thumbnail" className="w-14 h-14 object-cover" /> : "💚"}
                    </div>
                    <div className="flex-1">
                        <div className="flex items-center justify-between">
                            <div className="font-medium">{playlist.name}</div>
                            <div className="text-sm text-zinc-300/90">
                                {selectedCount}/{total} selected
                                {completedCount > 0 && (
                                    <span className="ml-2 text-emerald-400">({completedCount} completed)</span>
                                )}
                            </div>
                        </div>
                        <div className="mt-2 h-1.5 w-full rounded-full bg-white/10">
                            <div className="h-1.5 rounded-full bg-[var(--accent)]" style={{ width: `${ratio}%` }} />
                        </div>
                    </div>
                    {typeof total === 'number' && (
                        <div className="text-[var(--accent)] text-sm font-semibold">+{selectedCount}</div>
                    )}
                </div>
            </button>
            {playlist.expanded && (
                <div className="border-t border-white/10">
                    <div className="flex items-center justify-between px-4 py-2 text-xs">
                        <span className="text-zinc-400">
                            Toggle selection
                            {completedCount > 0 && (
                                <span className="ml-1 text-emerald-400">({completedCount} already completed)</span>
                            )}
                        </span>
                        <label className="inline-flex items-center gap-2">
                            <input
                                type="checkbox"
                                className="h-4 w-4 accent-[var(--accent)]"
                                onChange={(e) => onToggleAll(e.target.checked)}
                                checked={total > 0 && selectedCount === total}
                                disabled={total === 0}
                            />
                            <span className={total === 0 ? 'text-zinc-600' : ''}>
                                {total === 0 ? 'All completed' : 'Select all'}
                            </span>
                        </label>
                    </div>
                    {loading ? (
                        <div className="p-4 text-center text-sm text-zinc-300/90">
                            <span className="inline-block h-4 w-4 mr-2 align-[-2px] rounded-full border-2 border-white/30 border-t-white animate-spin" />
                            Loading tracks...
                        </div>
                    ) : (
                        <div className={`max-h-96 overflow-y-auto overscroll-contain scrollbar-thin-dark ${(!playlist.tracks || playlist.tracks.length === 0) ? '' : 'divide-y divide-white/5'}`}>
                            {(!playlist.tracks || playlist.tracks.length === 0) ? (
                                <div className="p-4 text-center text-sm text-zinc-300/90">No tracks found for this playlist.</div>
                            ) : (
                                (playlist.tracks || []).map((t, index: number) => {
                                    const isCompleted = t.status === 'completed';
                                    const artistText = getTrackArtistText(t);
                                    return (
                                        <label
                                            key={t.id + index}
                                            className={`flex items-start gap-3 px-4 py-3 ${isCompleted ? 'opacity-60 cursor-not-allowed' : 'hover:bg-white/5 cursor-pointer'}`}
                                        >
                                            <input
                                                type="checkbox"
                                                checked={isCompleted ? false : (t.selected !== false)}
                                                onChange={(e) => !isCompleted && onToggleTrack(t.id, e.target.checked)}
                                                disabled={isCompleted}
                                                className={`h-4 w-4 accent-[var(--accent)] ${isCompleted ? 'cursor-not-allowed opacity-50' : ''}`}
                                                onClick={(e) => e.stopPropagation()}
                                                title={isCompleted ? 'This track has already been migrated' : ''}
                                            />
                                            <div className="h-10 w-10 overflow-hidden rounded bg-white/5">
                                                {t.thumbnail ? <img src={t?.thumbnail} alt="cover" className="w-10 h-10 object-cover" /> : <div className="w-10 h-10" />}
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <div className={`text-sm font-medium leading-tight ${isCompleted ? 'line-through text-zinc-500' : ''}`}>
                                                    {t?.name || 'Unknown track'}
                                                </div>
                                                <div className={`text-xs truncate ${isCompleted ? 'text-zinc-600' : 'text-zinc-400'}`}>
                                                    {artistText || (mode === "spotify-to-spotify" ? 'Spotify source track' : 'YouTube source track')}
                                                </div>
                                                <LinearTrackFlow mode={mode} track={t} />
                                            </div>
                                            <div className="self-start pt-0.5">
                                                <StatusBadge status={t.status} />
                                            </div>
                                        </label>
                                    );
                                })
                            )}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

function LinearTrackFlow({ mode, track }: { mode: Mode; track: MigrationTrack }) {
    const sourceSubtitle = getTrackArtistText(track) || (mode === "yt-to-spotify" ? "YouTube source" : "Spotify source");
    const confidence = formatConfidence(track.matchConfidence);
    const targetArtists = (track.targetTrackArtists || []).join(", ");

    let actionLabel = "Transfer";
    let actionTitle = "Queued for copy";
    let actionSubtitle = "Runs when the transfer starts.";
    let actionTone: "neutral" | "accent" | "success" | "danger" = "accent";
    let resultTitle = "Waiting for target copy";
    let resultSubtitle = "The migrated result will appear here.";
    let resultTone: "neutral" | "accent" | "success" | "danger" = "neutral";

    if (mode === "yt-to-spotify") {
        actionLabel = "Lookup";
        actionTitle = track.searchQuery || "Spotify search pending";
        actionSubtitle = confidence || (track.status === "pending" ? "We search Spotify using the source title and artist." : "Search completed.");

        if (track.status === "completed") {
            actionTone = "success";
            resultTone = "success";
            resultTitle = track.targetTrackName || "Matched on Spotify";
            resultSubtitle = [targetArtists, track.targetTrackAlbum].filter(Boolean).join(" • ") || "Ready to land in the target playlist.";
        } else if (track.status === "not_found") {
            actionTone = "danger";
            resultTone = "danger";
            resultTitle = "No Spotify match";
            resultSubtitle = track.searchQuery ? `Tried: ${track.searchQuery}` : "No confident target track was found.";
        }
    } else if (track.status === "completed") {
        actionTitle = "Copied to target";
        actionSubtitle = "Same Spotify track moved across accounts.";
        actionTone = "success";
        resultTitle = track.targetTrackName || track.name;
        resultSubtitle = "Available in the target playlist.";
        resultTone = "success";
    } else if (track.status === "not_found") {
        actionTitle = "Copy failed";
        actionSubtitle = "Spotify rejected this transfer attempt.";
        actionTone = "danger";
        resultTitle = "Retry needed";
        resultSubtitle = "Run the transfer again for this track.";
        resultTone = "danger";
    }

    return (
        <div className="mt-3 grid gap-2 text-[11px] sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_minmax(0,1fr)]">
            <FlowNode
                label="Source"
                title={track.name || "Unknown track"}
                subtitle={sourceSubtitle}
                tone="neutral"
            />
            <FlowConnector />
            <FlowNode
                label={actionLabel}
                title={actionTitle}
                subtitle={actionSubtitle}
                tone={actionTone}
            />
            <FlowConnector />
            <FlowNode
                label="Result"
                title={resultTitle}
                subtitle={resultSubtitle}
                tone={resultTone}
            />
        </div>
    );
}

function FlowConnector() {
    return (
        <div className="hidden items-center justify-center text-zinc-500 sm:flex">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M2 8h10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                <path d="M8.5 4.5 12 8l-3.5 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
        </div>
    );
}

function FlowNode({ label, title, subtitle, tone }: { label: string; title: string; subtitle: string; tone: "neutral" | "accent" | "success" | "danger" }) {
    const toneClasses = tone === "success"
        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-100"
        : tone === "danger"
            ? "border-rose-500/30 bg-rose-500/10 text-rose-100"
            : tone === "accent"
                ? "border-sky-500/25 bg-sky-500/10 text-sky-100"
                : "border-white/10 bg-white/5 text-zinc-100";

    return (
        <div className={`min-w-0 rounded-xl border px-3 py-2 ${toneClasses}`}>
            <div className="text-[10px] uppercase tracking-[0.18em] text-zinc-400">{label}</div>
            <div className="mt-1 truncate text-xs font-semibold">{title}</div>
            <div className="mt-1 break-words text-[11px] text-zinc-300/85">{subtitle}</div>
        </div>
    );
}

function StatusBadge({ status }: { status?: 'pending' | 'completed' | 'not_found' | string }) {
    const color = status === 'completed' ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
        : status === 'not_found' ? 'bg-rose-500/20 text-rose-300 border-rose-500/30'
            : 'bg-amber-500/20 text-amber-300 border-amber-500/30';
    const label = status === 'completed' ? 'Completed' : status === 'not_found' ? 'Not found' : 'Pending';
    return (
        <span className={`ml-2 shrink-0 rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-wide ${color}`}>{label}</span>
    );
}
