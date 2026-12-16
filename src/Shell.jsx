import { useState } from "react";
import App from "./App.jsx";
import SellerHome from "./SellerHome.jsx";
import "./shell.css";

// Payment links open first; the Operations area contains the wider merchant workspace.
export default function Shell(props) {
  const [tab, setTab] = useState("links");
  const [openedAll, setOpenedAll] = useState(false);

  return (
    <div className="shell">
      {/* Both stay mounted once opened, so switching tabs does not wipe demo activity. */}
      <div hidden={tab !== "links"}><SellerHome {...props} /></div>
      {openedAll && <div hidden={tab !== "all"}><App {...props} active={tab === "all"} /></div>}
      <nav className="shell-nav">
        <button className={tab === "links" ? "on" : ""} onClick={() => setTab("links")}>Payment links</button>
        <button className={tab === "all" ? "on" : ""} onClick={() => { setOpenedAll(true); setTab("all"); }}>Operations</button>
      </nav>
    </div>
  );
}
