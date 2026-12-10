import { redirect } from "react-router";

export function loader()
{
    return redirect("/invalid-url");
}

export default function UnmatchedRoute()
{
    return null;
}
