"use client";
import { useEffect } from "react";


export default function Redirect() {

    useEffect(() => {
        const code = new URLSearchParams(window.location.search).get("code");
        console.log(code);
        generateRefreshToken(code || "");
    }, []);


    async function generateRefreshToken(code: string) {
        debugger
        if (code == "") return
        const sourceCreds = localStorage && JSON.parse(localStorage.getItem('sourceCreds') || '{}');
        const response = await fetch(`https://oauth2.googleapis.com/token`, {
            method: "POST",
            body: JSON.stringify({
                code,
                client_id: sourceCreds.clientId,
                client_secret: sourceCreds.clientSecret,
                redirect_uri: process.env.NEXT_PUBLIC_YT_REDIRECTURI ?? "",
                grant_type: "authorization_code"
            })
        });
        const data = await response.json();
        console.log(data, "data");
        if (localStorage) {
            localStorage.setItem('ytSourceCode', data.refresh_token);
            localStorage.removeItem('sourceCreds');
        }
        console.log("window.opener", window);
        if (window.opener) {
            console.log("inside IF");
            
            window.opener.postMessage({ token: data.refresh_token, which: "source" }, window.location.origin);
            setTimeout(() => {
                try {
                    window.close();
                } catch (e) {
                    console.warn('Could not close window due to COOP policy:', e);
                }
            }, 150);
        }
    }

    return <div className="flex justify-center items-center h-screen">Redirect....</div>;
}
