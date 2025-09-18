import axios from "axios";
import { NextResponse, NextRequest } from "next/server";


export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const config = {
            url: "https://developer.spotify.com/api/ws4d/warp/clients/32ef0a48167c4f0b9d65378373ab16dc/users",
            method: "GET",
            headers: {
                "Authorization": `Bearer ${process.env.NEXT_PUBLIC_DEVELOPER_SPOTIFY_TOKEN}`
            }
        }
        const usersResponse = await axios(config);
        const userId = usersResponse.data.users.length > 0 ? usersResponse.data.users[0].id : null;
        if (usersResponse.data.users.length < 25) {
            const config = {
                url: "https://developer.spotify.com/api/ws4d/warp/clients/32ef0a48167c4f0b9d65378373ab16dc/users",
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${process.env.NEXT_PUBLIC_DEVELOPER_SPOTIFY_TOKEN}`
                },
                data: {
                    name: body.targetEmail.split("@")[0],
                    email: body.targetEmail
                }
            }
            try {
                const addResponse = await axios(config);
            } catch (error: any) {
                if (error.response.status == 409) {
                    const deleteUserId = usersResponse.data.users.find((user: any) => user.email === body.email)?.id;
                    const deleteConfig = {
                        url: `https://developer.spotify.com/api/ws4d/warp/clients/32ef0a48167c4f0b9d65378373ab16dc/users/id/${deleteUserId}`,
                        method: "DELETE",
                        headers: {
                            "Authorization": `Bearer ${process.env.NEXT_PUBLIC_DEVELOPER_SPOTIFY_TOKEN}`
                        }
                    }
                    await axios(deleteConfig);
                    const addResponse = await axios(config);
                }
            }
        }
        else {
            const config = {
                url: `https://developer.spotify.com/api/ws4d/warp/clients/32ef0a48167c4f0b9d65378373ab16dc/users/id/${userId}`,
                method: "DELETE",
                headers: {
                    "Authorization": `Bearer ${process.env.NEXT_PUBLIC_DEVELOPER_SPOTIFY_TOKEN}`
                }
            }
            await axios(config);
            const createConfig = {
                url: "https://developer.spotify.com/api/ws4d/warp/clients/32ef0a48167c4f0b9d65378373ab16dc/users",
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${process.env.NEXT_PUBLIC_DEVELOPER_SPOTIFY_TOKEN}`
                },
                data: {
                    name: body.targetEmail.split("@")[0],
                    email: body.targetEmail
                }
            }
            const addResponse = await axios(createConfig);
        }

        if (body.type === "spotify-to-spotify") {
            const config = {
                url: "https://developer.spotify.com/api/ws4d/warp/clients/32ef0a48167c4f0b9d65378373ab16dc/users",
                method: "GET",
                headers: {
                    "Authorization": `Bearer ${process.env.NEXT_PUBLIC_DEVELOPER_SPOTIFY_TOKEN}`
                }
            }
            const usersResponse = await axios(config);
            const userId = usersResponse.data.users.length > 0 ? usersResponse.data.users[0].id : null;
            if (usersResponse.data.users.length < 25) {
                const config = {
                    url: "https://developer.spotify.com/api/ws4d/warp/clients/32ef0a48167c4f0b9d65378373ab16dc/users",
                    method: "POST",
                    headers: {
                        "Authorization": `Bearer ${process.env.NEXT_PUBLIC_DEVELOPER_SPOTIFY_TOKEN}`
                    },
                    data: {
                        name: body.sourceEmail.split("@")[0],
                        email: body.sourceEmail
                    }
                }
                try {
                    const addResponse = await axios(config);
                } catch (error: any) {
                    if (error.response.status == 409) {
                        const deleteUserId = usersResponse.data.users.find((user: any) => user.email === body.email)?.id;
                        const deleteConfig = {
                            url: `https://developer.spotify.com/api/ws4d/warp/clients/32ef0a48167c4f0b9d65378373ab16dc/users/id/${deleteUserId}`,
                            method: "DELETE",
                            headers: {
                                "Authorization": `Bearer ${process.env.NEXT_PUBLIC_DEVELOPER_SPOTIFY_TOKEN}`
                            }
                        }
                        await axios(deleteConfig);
                        const addResponse = await axios(config);
                    }
                }
            }
            else {
                const config = {
                    url: `https://developer.spotify.com/api/ws4d/warp/clients/32ef0a48167c4f0b9d65378373ab16dc/users/id/${userId}`,
                    method: "DELETE",
                    headers: {
                        "Authorization": `Bearer ${process.env.NEXT_PUBLIC_DEVELOPER_SPOTIFY_TOKEN}`
                    }
                }
                await axios(config);
                const createConfig = {
                    url: "https://developer.spotify.com/api/ws4d/warp/clients/32ef0a48167c4f0b9d65378373ab16dc/users",
                    method: "POST",
                    headers: {
                        "Authorization": `Bearer ${process.env.NEXT_PUBLIC_DEVELOPER_SPOTIFY_TOKEN}`
                    },
                    data: {
                        name: body.targetEmail.split("@")[0],
                        email: body.targetEmail
                    }
                }
                const addResponse = await axios(createConfig);
            }
        }



        const output = {
            message: "User added successfully"
        }
        return NextResponse.json(output);
    } catch (error) {
        return NextResponse.json({ error: "Failed to add user" }, { status: 500 });
    }
}