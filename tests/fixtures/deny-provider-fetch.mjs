globalThis.fetch = async (input) => {
  const url = new URL(String(input));
  const fullName = process.env.HAPPYMACHINES_FIXTURE_GITHUB_REPO;
  if (fullName && url.origin === "https://api.github.com" && url.pathname === `/repos/${fullName}`) {
    return Response.json({
      full_name: fullName,
      default_branch: "main",
      private: false,
      size: 4,
      clone_url: `https://github.com/${fullName}.git`,
      html_url: `https://github.com/${fullName}`,
    });
  }
  throw new Error("External network access is disabled in this fixture");
};
