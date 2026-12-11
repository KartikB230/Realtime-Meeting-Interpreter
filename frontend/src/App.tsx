import { Routes, Route, Navigate } from "react-router-dom";
import Home from "./pages/Home";
import Meeting from "./pages/Meeting";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/join/:meetingId" element={<JoinRedirect />} />
      <Route path="/meeting/:meetingId" element={<Meeting />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

// /join/ABC123 (from the QR code) asks for a name before entering the room.
function JoinRedirect() {
  return <Home />;
}
