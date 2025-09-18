"use client";
import { useEffect } from "react";
import axios from "axios";

export default function SpotifyRedirect() {
    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const code = params.get("code");
        const which = params.get("state") as "source" | "target" | null;
        console.log(code);
        getAccessToken(code || "", which || undefined);
    }, []);

    async function getAccessToken(code: string, which?: "source" | "target") {
        try {
            debugger
            const body = new URLSearchParams();
            body.append('grant_type', 'authorization_code');
            body.append('code', code);
            body.append('redirect_uri', process.env.NEXT_PUBLIC_REDIRECTURI || "");

            if(localStorage){
                var sourceCreds = JSON.parse(localStorage.getItem('sourceCreds') || '{}');
                var targetCreds = JSON.parse(localStorage.getItem('targetCreds') || '{}');
            }

            const creds = which === 'target' ? targetCreds : sourceCreds;
            const basicAuth = typeof window !== 'undefined' ? btoa(`${creds.clientId}:${creds.clientSecret}`) : '';

            const response = await axios.post(
                "https://accounts.spotify.com/api/token",
                body, // Pass the encoded body
                {
                    headers: {
                        Authorization: `Basic ${basicAuth}`, // Base64 encode client_id:client_secret
                        "Content-Type": "application/x-www-form-urlencoded",
                    },
                }
            )

            if (response.status == 200) {
                const response1 = await axios.get('https://api.spotify.com/v1/me/tracks', {
                    headers: {
                        Authorization: 'Bearer ' + response.data.access_token
                    }
                })
                if (response1.status == 200) {
                    const storageKey = which === 'target' ? 'spotifyTargetCode' : 'spotifySourceCode';
                    localStorage.setItem(storageKey, response.data.refresh_token)
                    localStorage.removeItem(`${which?.toLowerCase()}Creds`)
                    // setAuthorizationCode({ ...authorizationCode, [type + 'Code']: response.data.refresh_token });
                    try {
                        // Notify opener (main window) and close this popup
                        if (window.opener) {
                            window.opener.postMessage({ token: response.data.refresh_token, which }, window.location.origin);
                        }
                    } catch (err) {
                        console.warn('postMessage to opener failed', err);
                    } finally {
                        setTimeout(() => {
                            try {
                                window.close();
                            } catch (e) {
                                console.warn('Could not close window due to COOP policy:', e);
                            }
                        }, 150);
                    }
                }
            }

        } catch (error) {
            console.error("Error fetching access token:", error);
            // Best-effort notify opener of failure and close
            try {
                if (window.opener) {
                    window.opener.postMessage({ error: true, which: new URLSearchParams(window.location.search).get('state') }, window.location.origin);
                }
            } finally {
                setTimeout(() => {
                    try {
                        window.close();
                    } catch (e) {
                        console.warn('Could not close window due to COOP policy:', e);
                    }
                }, 150);
            }
        }
    }

    async function generateRefreshToken(code: string) {
        debugger
        if (code == "") return
        const response = await fetch(`https://oauth2.googleapis.com/token`, {
            method: "POST",
            body: JSON.stringify({
                code,
                client_id: "216114294106-ne9o6bmbhqtgjvf6sulg82h1uqem78qa.apps.googleusercontent.com",
                client_secret: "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",
                redirect_uri: "http://localhost:3000/redirect",
                grant_type: "authorization_code"
            })
        });
        const data = await response.json();
        console.log(data, "data");
    }

    return <div className="flex justify-center items-center h-screen">Redirect....</div>;
}