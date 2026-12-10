// Renders the whole app, as the browser shows it, at a path; the server is the fake API.

import { act, render } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { queryClient } from "../lib/queries";
import { router } from "../router";

/** The app at `path` (with its search, e.g. "/transactions?scope=account:1"). */
export async function renderApp(path: string) {
    const result = render(
        <QueryClientProvider client={queryClient}>
            <RouterProvider router={router} />
        </QueryClientProvider>,
    );
    // Only a mounted router finishes a navigation: render first, then go to the path
    await act(() => router.navigate({ href: path }));
    return result;
}
