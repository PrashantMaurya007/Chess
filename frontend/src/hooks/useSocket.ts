import { useState, useEffect } from "react";

const webSocketUrl = "ws://localhost:8080";

export const useSocket = () => {
    const[socket, setSocket] = useState<WebSocket | null>(null);

    useEffect(() => {
        const ws = new WebSocket(webSocketUrl);
        ws.onopen= () =>{
        setSocket(ws);
    }

    ws.onclose = () => {
        setSocket(null);
    }

    return () => {
        ws.close();
    }
},[]); 

    return socket;
}  



