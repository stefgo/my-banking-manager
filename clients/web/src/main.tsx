import "./zodConfig";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { setNonce } from "get-nonce";
import { dropObsoleteSettings } from "./lib/localSettings";
import { cspNonce } from "./lib/nonce";
import { queryClient } from "./lib/queries";
import { router } from "./router";
import "./styles/app.css";

dropObsoleteSettings();
// The <style> elements of react-remove-scroll (dialogs, menus, popovers) take it from get-nonce
const nonce = cspNonce();
if (nonce) setNonce(nonce);

createRoot(document.getElementById("root")!).render(
    <StrictMode>
        <QueryClientProvider client={queryClient}>
            <RouterProvider router={router} />
        </QueryClientProvider>
    </StrictMode>,
);
