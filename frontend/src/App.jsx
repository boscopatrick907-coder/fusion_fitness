import { Route, Routes } from "react-router-dom";

export default function App() {
  return (
    <Routes>
      <Route
        path="*"
        element={
          <main style={{ padding: "2rem", maxWidth: "390px", margin: "0 auto" }}>
            <h1>Fusion Fitness</h1>
            <p>Gym Manager frontend setup is ready.</p>
          </main>
        }
      />
    </Routes>
  );
}
