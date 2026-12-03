const API_URL =
    window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost"
        ? "http://127.0.0.1:8000"
        : "https://bizpilotai-09rs.onrender.com";

const TOKEN_STORAGE_KEY = "bizpilot_access_token";

const PAGE_META = {
    dashboard: {
        title: "Dashboard",
        subtitle: "Overview of your organization activity",
    },
    business: {
        title: "Business Configuration",
        subtitle: "Manage your company profile and active services",
    },
    assistant: {
        title: "AI Assistant",
        subtitle: "Configure AI tone, language, and chat with business context",
    },
    knowledge: {
        title: "Knowledge Base",
        subtitle: "Add and maintain FAQs used by your AI assistant",
    },
    leads: {
        title: "Lead Management",
        subtitle: "Capture, search, filter, and update customer leads",
    },
    automation: {
        title: "Automation",
        subtitle: "Create and toggle workflow automation rules",
    },
    settings: {
        title: "Settings",
        subtitle: "Configure platform preferences for your organization",
    },
};

const state = {
    accessToken: sessionStorage.getItem(TOKEN_STORAGE_KEY) || null,
    user: null,
    organizationName: null,
    activePage: "dashboard",
};

// DOM References
const loginView = document.getElementById("login-view");
const appShell = document.getElementById("app-shell");
const loginForm = document.getElementById("login-form");
const loginEmailInput = document.getElementById("login-email");
const loginPasswordInput = document.getElementById("login-password");
const loginSubmitBtn = document.getElementById("login-submit");
const loginAlert = document.getElementById("login-alert");

const sidebar = document.getElementById("sidebar");
const sidebarBackdrop = document.getElementById("sidebar-backdrop");
const menuToggleBtn = document.getElementById("menu-toggle");
const sidebarCloseBtn = document.getElementById("sidebar-close");
const logoutBtn = document.getElementById("logout-btn");

const navButtons = document.querySelectorAll(".nav-btn[data-page]");
const pages = document.querySelectorAll(".page");
const pageTitle = document.getElementById("page-title");
const pageSubtitle = document.getElementById("page-subtitle");

const userEmailEl = document.getElementById("user-email");
const userRoleEl = document.getElementById("user-role");
const userAvatarEl = document.getElementById("user-avatar");
const orgBadgeEl = document.getElementById("org-badge");
const toastContainer = document.getElementById("toast-container");

// =====================================
// UI HELPERS (NO innerHTML FOR DATA)
// =====================================

function showAlert(el, message, type = "info") {
    el.textContent = message;
    el.className = `alert alert-${type}`;
    el.classList.remove("hidden");
}

function hideAlert(el) {
    el.textContent = "";
    el.className = "alert hidden";
}

function setPageState(pageId, message, type = "loading") {
    const banner = document.getElementById(`${pageId}-state`);
    if (!banner) return;
    if (!message) {
        banner.textContent = "";
        banner.className = "state-banner hidden";
        return;
    }
    banner.textContent = message;
    banner.className = `state-banner state-${type}`;
}

function showToast(message, type = "info") {
    const toast = document.createElement("div");
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    toastContainer.appendChild(toast);

    setTimeout(() => {
        toast.remove();
    }, 4500);
}

function renderPlaceholderState(pageId, heading, description) {
    const container = document.getElementById(`${pageId}-content`);
    if (!container) return;

    const card = document.createElement("div");
    card.className = "state-empty";

    const title = document.createElement("h3");
    title.textContent = heading;
    title.style.marginBottom = "8px";
    title.style.color = "var(--text)";

    const desc = document.createElement("p");
    desc.className = "muted";
    desc.textContent = description;

    card.appendChild(title);
    card.appendChild(desc);
    container.replaceChildren(card);
}

function closeMobileSidebar() {
    sidebar.classList.remove("open");
    sidebarBackdrop.classList.add("hidden");
}

function openMobileSidebar() {
    sidebar.classList.add("open");
    sidebarBackdrop.classList.remove("hidden");
}

// =====================================
// API CLIENT WITH SESSION EXPIRY HANDLING
// =====================================

async function apiFetch(path, options = {}) {
    const headers = new Headers(options.headers || {});
    if (state.accessToken) {
        headers.set("Authorization", `Bearer ${state.accessToken}`);
    }
    if (options.body && !headers.has("Content-Type")) {
        headers.set("Content-Type", "application/json");
    }

    const response = await fetch(`${API_URL}${path}`, {
        ...options,
        headers,
    });

    let payload = null;
    try {
        payload = await response.json();
    } catch {
        payload = null;
    }

    if (response.status === 401 && path !== "/login") {
        handleExpiredSession(
            (payload && payload.detail) || "Your session has expired. Please sign in again."
        );
        throw new Error("Session expired");
    }

    if (!response.ok) {
        const message =
            (payload && (payload.detail || payload.message)) ||
            `Request failed (${response.status})`;
        throw new Error(message);
    }

    return payload;
}

// =====================================
// AUTHENTICATION & SESSION MANAGEMENT
// =====================================

function setAuthenticatedUI(user, organizationName = null) {
    state.user = user;
    state.organizationName = organizationName;

    const email = user?.email || "Unknown user";
    userEmailEl.textContent = email;
    userRoleEl.textContent = user?.role || "member";
    userAvatarEl.textContent = email.slice(0, 1).toUpperCase();
    orgBadgeEl.textContent = organizationName || "Workspace";

    loginView.classList.add("hidden");
    appShell.classList.remove("hidden");
    document.body.classList.remove("is-unauthenticated");
}

function clearSessionToLogin(alertMessage = "", alertType = "info") {
    state.accessToken = null;
    state.user = null;
    state.organizationName = null;
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);

    closeMobileSidebar();
    appShell.classList.add("hidden");
    loginView.classList.remove("hidden");
    document.body.classList.add("is-unauthenticated");

    if (alertMessage) {
        showAlert(loginAlert, alertMessage, alertType);
    } else {
        hideAlert(loginAlert);
    }
}

function handleExpiredSession(message) {
    clearSessionToLogin(message, "error");
}

async function restoreSession() {
    if (!state.accessToken) {
        clearSessionToLogin();
        return;
    }

    try {
        const data = await apiFetch("/me");
        setAuthenticatedUI(data.user, data.organization_name);
        navigateTo("dashboard");
    } catch (error) {
        if (error.message !== "Session expired") {
            clearSessionToLogin(error.message, "error");
        }
    }
}

loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    hideAlert(loginAlert);

    const email = loginEmailInput.value.trim();
    const password = loginPasswordInput.value;

    if (!email || !password) {
        showAlert(loginAlert, "Please enter both your email and password.", "error");
        return;
    }

    loginSubmitBtn.disabled = true;
    loginSubmitBtn.textContent = "Signing in...";

    try {
        const data = await apiFetch("/login", {
            method: "POST",
            body: JSON.stringify({ email, password }),
        });

        state.accessToken = data.access_token;
        sessionStorage.setItem(TOKEN_STORAGE_KEY, data.access_token);

        let orgName = null;
        try {
            const me = await apiFetch("/me");
            orgName = me.organization_name;
            setAuthenticatedUI(me.user, orgName);
        } catch {
            setAuthenticatedUI(data.user, null);
        }

        loginForm.reset();
        showToast("Signed in successfully.", "success");
        navigateTo("dashboard");
    } catch (error) {
        showAlert(loginAlert, error.message, "error");
    } finally {
        loginSubmitBtn.disabled = false;
        loginSubmitBtn.textContent = "Sign In";
    }
});

logoutBtn.addEventListener("click", async () => {
    logoutBtn.disabled = true;
    try {
        if (state.accessToken) {
            await apiFetch("/logout", { method: "POST" });
        }
    } catch {
        // Ignore network/expiry errors on logout and clear local session
    } finally {
        logoutBtn.disabled = false;
        clearSessionToLogin("You have been logged out.", "success");
    }
});

// =====================================
// NAVIGATION & MODULE LOADERS
// =====================================

function navigateTo(pageId) {
    if (!state.accessToken) {
        clearSessionToLogin("Please sign in to continue.", "error");
        return;
    }

    state.activePage = pageId;

    navButtons.forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.page === pageId);
    });

    pages.forEach((page) => {
        page.classList.toggle("active", page.id === pageId);
    });

    const meta = PAGE_META[pageId] || { title: pageId, subtitle: "" };
    pageTitle.textContent = meta.title;
    pageSubtitle.textContent = meta.subtitle;

    closeMobileSidebar();
    loadPage(pageId);
}

function formatDateTime(value) {
    if (!value) return "—";
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return String(value);
    return parsed.toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
    });
}

function createStatusBadge(status) {
    const normalized = String(status || "new").toLowerCase();
    const badge = document.createElement("span");
    const known = ["new", "contacted", "converted", "lost"];
    badge.className = `badge ${known.includes(normalized) ? `badge-${normalized}` : "badge-neutral"}`;
    badge.textContent = normalized;
    return badge;
}

function loadPage(pageId) {
    if (pageId === "dashboard") {
        loadDashboard();
        return;
    }
    if (pageId === "business") {
        loadBusinessConfiguration();
        return;
    }
    if (pageId === "assistant") {
        loadAIAssistant();
        return;
    }
    if (pageId === "knowledge") {
        loadKnowledgeBase();
        return;
    }
    if (pageId === "leads") {
        loadLeadsPage();
        return;
    }
    if (pageId === "automation") {
        loadAutomationPage();
        return;
    }
    if (pageId === "settings") {
        loadSettingsPage();
        return;
    }
    setPageState(pageId, "");
    const meta = PAGE_META[pageId] || { title: pageId, subtitle: "" };
    renderPlaceholderState(
        pageId,
        `${meta.title} Module`,
        "Ready to be wired in the next step."
    );
}

// =====================================
// MODULE 2: DASHBOARD
// =====================================

async function loadDashboard() {
    const container = document.getElementById("dashboard-content");
    setPageState("dashboard", "Loading dashboard metrics...", "loading");

    try {
        const data = await apiFetch("/dashboard");
        setPageState("dashboard", "");

        const stack = document.createElement("div");
        stack.className = "section-stack";

        const metricsGrid = document.createElement("div");
        metricsGrid.className = "metrics-grid";

        const metricDefs = [
            { label: "Total Leads", value: data.total_leads ?? 0 },
            { label: "New Leads", value: data.new_leads ?? 0 },
            { label: "Conversations", value: data.conversations ?? 0 },
            {
                label: "Business Profiles",
                value: data.business_profiles ?? data.active_businesses ?? 0,
            },
            {
                label: "Active Automation Rules",
                value: data.active_automation_rules ?? 0,
            },
            {
                label: "Knowledge Entries",
                value: data.knowledge_base_entries ?? 0,
            },
        ];

        metricDefs.forEach((metric) => {
            const card = document.createElement("div");
            card.className = "metric-card";

            const label = document.createElement("span");
            label.className = "metric-label";
            label.textContent = metric.label;

            const value = document.createElement("strong");
            value.className = "metric-value";
            value.textContent = String(metric.value);

            card.appendChild(label);
            card.appendChild(value);
            metricsGrid.appendChild(card);
        });

        stack.appendChild(metricsGrid);

        // Recent Leads Card
        const recentCard = document.createElement("div");
        recentCard.className = "card";

        const header = document.createElement("div");
        header.className = "section-header";

        const titleWrap = document.createElement("div");
        const heading = document.createElement("h2");
        heading.textContent = "Recent Leads";
        const sub = document.createElement("p");
        sub.className = "muted";
        sub.textContent = "Latest 5 enquiries received by your organization";
        titleWrap.appendChild(heading);
        titleWrap.appendChild(sub);

        const actions = document.createElement("div");
        actions.className = "action-row";

        const refreshBtn = document.createElement("button");
        refreshBtn.type = "button";
        refreshBtn.className = "btn btn-secondary btn-sm";
        refreshBtn.textContent = "Refresh";
        refreshBtn.addEventListener("click", loadDashboard);

        const viewLeadsBtn = document.createElement("button");
        viewLeadsBtn.type = "button";
        viewLeadsBtn.className = "btn btn-primary btn-sm";
        viewLeadsBtn.textContent = "Manage Leads";
        viewLeadsBtn.addEventListener("click", () => navigateTo("leads"));

        actions.appendChild(refreshBtn);
        actions.appendChild(viewLeadsBtn);

        header.appendChild(titleWrap);
        header.appendChild(actions);
        recentCard.appendChild(header);

        const recentLeads = Array.isArray(data.recent_leads) ? data.recent_leads : [];

        if (recentLeads.length === 0) {
            const empty = document.createElement("div");
            empty.className = "state-empty";
            empty.textContent = "No leads found yet. New customer enquiries will appear here.";
            recentCard.appendChild(empty);
        } else {
            const tableWrap = document.createElement("div");
            tableWrap.className = "table-wrap";

            const table = document.createElement("table");
            table.className = "data-table";

            const thead = document.createElement("thead");
            const headRow = document.createElement("tr");
            ["Customer", "Email", "Service", "Status", "Created"].forEach((col) => {
                const th = document.createElement("th");
                th.textContent = col;
                headRow.appendChild(th);
            });
            thead.appendChild(headRow);

            const tbody = document.createElement("tbody");
            recentLeads.forEach((lead) => {
                const tr = document.createElement("tr");

                const tdName = document.createElement("td");
                tdName.textContent = lead.customer_name || "—";

                const tdEmail = document.createElement("td");
                tdEmail.textContent = lead.customer_email || "—";

                const tdService = document.createElement("td");
                tdService.textContent = lead.service_name || "—";

                const tdStatus = document.createElement("td");
                tdStatus.appendChild(createStatusBadge(lead.status));

                const tdDate = document.createElement("td");
                tdDate.textContent = formatDateTime(lead.created_at);

                tr.appendChild(tdName);
                tr.appendChild(tdEmail);
                tr.appendChild(tdService);
                tr.appendChild(tdStatus);
                tr.appendChild(tdDate);
                tbody.appendChild(tr);
            });

            table.appendChild(thead);
            table.appendChild(tbody);
            tableWrap.appendChild(table);
            recentCard.appendChild(tableWrap);
        }

        stack.appendChild(recentCard);
        container.replaceChildren(stack);
    } catch (error) {
        if (error.message === "Session expired") return;
        setPageState("dashboard", `Could not load dashboard: ${error.message}`, "error");

        const retryWrap = document.createElement("div");
        retryWrap.className = "state-empty";
        const msg = document.createElement("p");
        msg.className = "muted";
        msg.style.marginBottom = "12px";
        msg.textContent = "Unable to load dashboard metrics right now.";
        const retryBtn = document.createElement("button");
        retryBtn.type = "button";
        retryBtn.className = "btn btn-secondary btn-sm";
        retryBtn.textContent = "Try Again";
        retryBtn.addEventListener("click", loadDashboard);
        retryWrap.appendChild(msg);
        retryWrap.appendChild(retryBtn);
        container.replaceChildren(retryWrap);
    }
}

// =====================================
// MODULE 3: BUSINESS CONFIGURATION
// =====================================

const INDUSTRY_OPTIONS = [
    "Retail",
    "Education",
    "Healthcare",
    "Technology",
    "Restaurant",
    "Real Estate",
    "Other",
];

function createFormField(labelText, inputEl) {
    const wrap = document.createElement("div");
    wrap.className = "field";
    const label = document.createElement("label");
    if (inputEl.id) label.htmlFor = inputEl.id;
    label.textContent = labelText;
    wrap.appendChild(label);
    wrap.appendChild(inputEl);
    return wrap;
}

async function loadBusinessConfiguration() {
    const container = document.getElementById("business-content");
    setPageState("business", "Loading business profile and services...", "loading");

    try {
        const data = await apiFetch("/business-profile");
        setPageState("business", "");
        renderBusinessConfiguration(data.profile || null, data.services || []);
    } catch (error) {
        if (error.message === "Session expired") return;
        setPageState("business", `Could not load business configuration: ${error.message}`, "error");

        const retryWrap = document.createElement("div");
        retryWrap.className = "state-empty";
        const msg = document.createElement("p");
        msg.className = "muted";
        msg.style.marginBottom = "12px";
        msg.textContent = "Unable to load business configuration.";
        const retryBtn = document.createElement("button");
        retryBtn.type = "button";
        retryBtn.className = "btn btn-secondary btn-sm";
        retryBtn.textContent = "Try Again";
        retryBtn.addEventListener("click", loadBusinessConfiguration);
        retryWrap.appendChild(msg);
        retryWrap.appendChild(retryBtn);
        container.replaceChildren(retryWrap);
    }
}

function renderBusinessConfiguration(profile, services) {
    const container = document.getElementById("business-content");
    let currentServices = Array.isArray(services) ? [...services] : [];
    let editingServiceId = null;

    const grid = document.createElement("div");
    grid.className = "split-grid";

    // ---- LEFT CARD: BUSINESS PROFILE ----
    const profileCard = document.createElement("div");
    profileCard.className = "card";

    const profileHeader = document.createElement("div");
    profileHeader.className = "section-header";
    const pTitleWrap = document.createElement("div");
    const pTitle = document.createElement("h2");
    pTitle.textContent = profile ? "Business Profile" : "Create Business Profile";
    const pSub = document.createElement("p");
    pSub.className = "muted";
    pSub.textContent = "Used by your AI assistant to answer customer enquiries accurately.";
    pTitleWrap.appendChild(pTitle);
    pTitleWrap.appendChild(pSub);
    profileHeader.appendChild(pTitleWrap);
    profileCard.appendChild(profileHeader);

    const profileAlert = document.createElement("div");
    profileAlert.className = "alert hidden";
    profileCard.appendChild(profileAlert);

    const profileForm = document.createElement("form");
    profileForm.className = "stack-form";

    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.id = "biz-name";
    nameInput.placeholder = "TechNova Solutions";
    nameInput.required = true;
    nameInput.value = profile?.business_name || "";

    const industrySelect = document.createElement("select");
    industrySelect.id = "biz-industry";
    const availableIndustries = [...INDUSTRY_OPTIONS];
    if (profile?.industry && !availableIndustries.includes(profile.industry)) {
        availableIndustries.unshift(profile.industry);
    }
    availableIndustries.forEach((ind) => {
        const opt = document.createElement("option");
        opt.value = ind;
        opt.textContent = ind;
        industrySelect.appendChild(opt);
    });
    industrySelect.value = profile?.industry || "Technology";

    const row1 = document.createElement("div");
    row1.className = "form-grid-2";
    row1.appendChild(createFormField("Business Name *", nameInput));
    row1.appendChild(createFormField("Industry", industrySelect));
    profileForm.appendChild(row1);

    const descInput = document.createElement("textarea");
    descInput.id = "biz-description";
    descInput.rows = 4;
    descInput.required = true;
    descInput.placeholder = "Describe what your business does...";
    descInput.value = profile?.description || "";
    profileForm.appendChild(createFormField("Business Description *", descInput));

    const emailInput = document.createElement("input");
    emailInput.type = "email";
    emailInput.id = "biz-email";
    emailInput.placeholder = "contact@company.com";
    emailInput.value = profile?.business_email || "";

    const phoneInput = document.createElement("input");
    phoneInput.type = "text";
    phoneInput.id = "biz-phone";
    phoneInput.placeholder = "+91 9876543210";
    phoneInput.value = profile?.business_phone || "";

    const row2 = document.createElement("div");
    row2.className = "form-grid-2";
    row2.appendChild(createFormField("Business Email", emailInput));
    row2.appendChild(createFormField("Business Phone", phoneInput));
    profileForm.appendChild(row2);

    const websiteInput = document.createElement("input");
    websiteInput.type = "url";
    websiteInput.id = "biz-website";
    websiteInput.placeholder = "https://example.com";
    websiteInput.value = profile?.website || "";
    profileForm.appendChild(createFormField("Website", websiteInput));

    const addressInput = document.createElement("textarea");
    addressInput.id = "biz-address";
    addressInput.rows = 2;
    addressInput.placeholder = "Street, City, Country";
    addressInput.value = profile?.address || "";
    profileForm.appendChild(createFormField("Business Address", addressInput));

    const saveProfileBtn = document.createElement("button");
    saveProfileBtn.type = "submit";
    saveProfileBtn.className = "btn btn-primary";
    saveProfileBtn.textContent = profile ? "Update Profile" : "Create Profile";
    profileForm.appendChild(saveProfileBtn);

    profileForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        hideAlert(profileAlert);

        const payload = {
            business_name: nameInput.value.trim(),
            industry: industrySelect.value,
            description: descInput.value.trim(),
            business_email: emailInput.value.trim(),
            business_phone: phoneInput.value.trim(),
            website: websiteInput.value.trim(),
            address: addressInput.value.trim(),
        };

        if (!payload.business_name || !payload.description) {
            showAlert(profileAlert, "Business name and description are required.", "error");
            return;
        }

        saveProfileBtn.disabled = true;
        saveProfileBtn.textContent = "Saving...";

        try {
            const res = await apiFetch("/business-profile", {
                method: "PUT",
                body: JSON.stringify(payload),
            });
            pTitle.textContent = "Business Profile";
            saveProfileBtn.textContent = "Update Profile";
            showAlert(profileAlert, res.message || "Business profile saved.", "success");
            showToast("Business profile saved.", "success");
        } catch (error) {
            if (error.message === "Session expired") return;
            showAlert(profileAlert, error.message, "error");
        } finally {
            saveProfileBtn.disabled = false;
            if (saveProfileBtn.textContent === "Saving...") {
                saveProfileBtn.textContent = profile ? "Update Profile" : "Create Profile";
            }
        }
    });

    profileCard.appendChild(profileForm);

    // ---- RIGHT CARD: SERVICES ----
    const servicesCard = document.createElement("div");
    servicesCard.className = "card";

    const svcHeader = document.createElement("div");
    svcHeader.className = "section-header";
    const sTitleWrap = document.createElement("div");
    const sTitle = document.createElement("h2");
    sTitle.textContent = "Business Services";
    const sSub = document.createElement("p");
    sSub.className = "muted";
    sSub.textContent = "Add, edit, activate, or remove the services you offer.";
    sTitleWrap.appendChild(sTitle);
    sTitleWrap.appendChild(sSub);
    svcHeader.appendChild(sTitleWrap);
    servicesCard.appendChild(svcHeader);

    const svcAlert = document.createElement("div");
    svcAlert.className = "alert hidden";
    servicesCard.appendChild(svcAlert);

    const svcForm = document.createElement("form");
    svcForm.className = "stack-form";

    const svcNameInput = document.createElement("input");
    svcNameInput.type = "text";
    svcNameInput.id = "svc-name";
    svcNameInput.placeholder = "e.g., Web Development";
    svcNameInput.required = true;

    const svcPriceInput = document.createElement("input");
    svcPriceInput.type = "text";
    svcPriceInput.id = "svc-price";
    svcPriceInput.placeholder = "Optional (e.g., 499)";

    const svcRow = document.createElement("div");
    svcRow.className = "form-grid-2";
    svcRow.appendChild(createFormField("Service Name *", svcNameInput));
    svcRow.appendChild(createFormField("Price", svcPriceInput));
    svcForm.appendChild(svcRow);

    const svcDescInput = document.createElement("textarea");
    svcDescInput.id = "svc-description";
    svcDescInput.rows = 2;
    svcDescInput.placeholder = "Short description of this service...";
    svcForm.appendChild(createFormField("Description", svcDescInput));

    const svcActiveLabel = document.createElement("label");
    svcActiveLabel.className = "checkbox-row";
    const svcActiveInput = document.createElement("input");
    svcActiveInput.type = "checkbox";
    svcActiveInput.checked = true;
    const svcActiveText = document.createElement("span");
    svcActiveText.textContent = "Active (visible to AI Assistant)";
    svcActiveLabel.appendChild(svcActiveInput);
    svcActiveLabel.appendChild(svcActiveText);
    svcForm.appendChild(svcActiveLabel);

    const svcBtnRow = document.createElement("div");
    svcBtnRow.className = "action-row";

    const svcSubmitBtn = document.createElement("button");
    svcSubmitBtn.type = "submit";
    svcSubmitBtn.className = "btn btn-primary";
    svcSubmitBtn.textContent = "Add Service";

    const svcCancelBtn = document.createElement("button");
    svcCancelBtn.type = "button";
    svcCancelBtn.className = "btn btn-ghost hidden";
    svcCancelBtn.textContent = "Cancel Edit";

    svcBtnRow.appendChild(svcSubmitBtn);
    svcBtnRow.appendChild(svcCancelBtn);
    svcForm.appendChild(svcBtnRow);

    function resetServiceForm() {
        editingServiceId = null;
        svcForm.reset();
        svcActiveInput.checked = true;
        svcSubmitBtn.textContent = "Add Service";
        svcCancelBtn.classList.add("hidden");
    }

    svcCancelBtn.addEventListener("click", () => {
        hideAlert(svcAlert);
        resetServiceForm();
    });

    const svcListWrap = document.createElement("div");
    svcListWrap.className = "item-list";

    function renderServicesList() {
        svcListWrap.replaceChildren();
        if (currentServices.length === 0) {
            const empty = document.createElement("div");
            empty.className = "state-empty";
            empty.textContent = "No services added yet. Add your first service above.";
            svcListWrap.appendChild(empty);
            return;
        }

        currentServices.forEach((svc) => {
            const card = document.createElement("div");
            card.className = "item-card";

            const top = document.createElement("div");
            top.className = "item-card-top";

            const info = document.createElement("div");
            const title = document.createElement("div");
            title.className = "item-title";
            title.textContent = svc.service_name;

            const meta = document.createElement("div");
            meta.className = "item-meta";
            const priceLabel =
                svc.price !== null && svc.price !== undefined && svc.price !== ""
                    ? `Price: ${svc.price}`
                    : "No price set";
            meta.textContent = priceLabel;

            info.appendChild(title);
            info.appendChild(meta);

            const statusBadge = document.createElement("span");
            statusBadge.className = `badge ${svc.is_active ? "badge-converted" : "badge-neutral"}`;
            statusBadge.textContent = svc.is_active ? "Active" : "Inactive";

            top.appendChild(info);
            top.appendChild(statusBadge);
            card.appendChild(top);

            if (svc.description) {
                const desc = document.createElement("p");
                desc.className = "muted";
                desc.textContent = svc.description;
                card.appendChild(desc);
            }

            const actions = document.createElement("div");
            actions.className = "action-row";

            const editBtn = document.createElement("button");
            editBtn.type = "button";
            editBtn.className = "btn btn-secondary btn-sm";
            editBtn.textContent = "Edit";
            editBtn.addEventListener("click", () => {
                editingServiceId = svc.id;
                svcNameInput.value = svc.service_name || "";
                svcPriceInput.value =
                    svc.price !== null && svc.price !== undefined ? String(svc.price) : "";
                svcDescInput.value = svc.description || "";
                svcActiveInput.checked = Boolean(svc.is_active);
                svcSubmitBtn.textContent = "Update Service";
                svcCancelBtn.classList.remove("hidden");
                hideAlert(svcAlert);
                svcNameInput.focus();
            });

            const toggleBtn = document.createElement("button");
            toggleBtn.type = "button";
            toggleBtn.className = "btn btn-ghost btn-sm";
            toggleBtn.textContent = svc.is_active ? "Deactivate" : "Activate";
            toggleBtn.addEventListener("click", async () => {
                toggleBtn.disabled = true;
                try {
                    const res = await apiFetch(`/services/${svc.id}`, {
                        method: "PUT",
                        body: JSON.stringify({
                            service_name: svc.service_name,
                            description: svc.description || "",
                            price: svc.price ?? null,
                            is_active: !svc.is_active,
                        }),
                    });
                    currentServices = currentServices.map((item) =>
                        item.id === svc.id ? res.service : item
                    );
                    renderServicesList();
                    showToast(
                        `Service "${svc.service_name}" ${res.service.is_active ? "activated" : "deactivated"}.`,
                        "info"
                    );
                } catch (error) {
                    if (error.message === "Session expired") return;
                    showAlert(svcAlert, error.message, "error");
                } finally {
                    toggleBtn.disabled = false;
                }
            });

            const deleteBtn = document.createElement("button");
            deleteBtn.type = "button";
            deleteBtn.className = "btn btn-danger btn-sm";
            deleteBtn.textContent = "Delete";
            deleteBtn.addEventListener("click", async () => {
                deleteBtn.disabled = true;
                try {
                    await apiFetch(`/services/${svc.id}`, { method: "DELETE" });
                    currentServices = currentServices.filter((item) => item.id !== svc.id);
                    if (editingServiceId === svc.id) {
                        resetServiceForm();
                    }
                    renderServicesList();
                    showToast("Service deleted.", "success");
                } catch (error) {
                    if (error.message === "Session expired") return;
                    showAlert(svcAlert, error.message, "error");
                } finally {
                    deleteBtn.disabled = false;
                }
            });

            actions.appendChild(editBtn);
            actions.appendChild(toggleBtn);
            actions.appendChild(deleteBtn);
            card.appendChild(actions);

            svcListWrap.appendChild(card);
        });
    }

    svcForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        hideAlert(svcAlert);

        const serviceName = svcNameInput.value.trim();
        if (!serviceName) {
            showAlert(svcAlert, "Service name is required.", "error");
            return;
        }

        const payload = {
            service_name: serviceName,
            description: svcDescInput.value.trim(),
            price: svcPriceInput.value.trim() || null,
            is_active: svcActiveInput.checked,
        };

        svcSubmitBtn.disabled = true;
        svcSubmitBtn.textContent = "Saving...";

        try {
            if (editingServiceId) {
                const res = await apiFetch(`/services/${editingServiceId}`, {
                    method: "PUT",
                    body: JSON.stringify(payload),
                });
                currentServices = currentServices.map((item) =>
                    item.id === editingServiceId ? res.service : item
                );
                showAlert(svcAlert, res.message || "Service updated.", "success");
                showToast("Service updated.", "success");
            } else {
                const res = await apiFetch("/services", {
                    method: "POST",
                    body: JSON.stringify(payload),
                });
                currentServices.push(res.service);
                showAlert(svcAlert, res.message || "Service added.", "success");
                showToast("Service added.", "success");
            }
            resetServiceForm();
            renderServicesList();
        } catch (error) {
            if (error.message === "Session expired") return;
            showAlert(svcAlert, error.message, "error");
            svcSubmitBtn.textContent = editingServiceId ? "Update Service" : "Add Service";
        } finally {
            svcSubmitBtn.disabled = false;
        }
    });

    servicesCard.appendChild(svcForm);
    const divider = document.createElement("div");
    divider.className = "divider";
    servicesCard.appendChild(divider);
    servicesCard.appendChild(svcListWrap);

    renderServicesList();

    grid.appendChild(profileCard);
    grid.appendChild(servicesCard);
    container.replaceChildren(grid);
}

// =====================================
// MODULE 4: AI ASSISTANT
// =====================================

const AI_TONE_OPTIONS = ["Friendly", "Professional", "Casual"];
const AI_LANGUAGE_OPTIONS = ["English", "Hindi", "Marathi"];

async function loadAIAssistant() {
    const container = document.getElementById("assistant-content");
    setPageState("assistant", "Loading AI assistant configuration and conversations...", "loading");

    try {
        const [configData, convData] = await Promise.all([
            apiFetch("/ai-config"),
            apiFetch("/conversations"),
        ]);
        setPageState("assistant", "");
        renderAIAssistant(
            configData.config || {
                tone: "Friendly",
                language: "English",
                custom_instructions: "",
            },
            convData.conversations || []
        );
    } catch (error) {
        if (error.message === "Session expired") return;
        setPageState("assistant", `Could not load AI Assistant: ${error.message}`, "error");

        const retryWrap = document.createElement("div");
        retryWrap.className = "state-empty";
        const msg = document.createElement("p");
        msg.className = "muted";
        msg.style.marginBottom = "12px";
        msg.textContent = "Unable to load AI Assistant.";
        const retryBtn = document.createElement("button");
        retryBtn.type = "button";
        retryBtn.className = "btn btn-secondary btn-sm";
        retryBtn.textContent = "Try Again";
        retryBtn.addEventListener("click", loadAIAssistant);
        retryWrap.appendChild(msg);
        retryWrap.appendChild(retryBtn);
        container.replaceChildren(retryWrap);
    }
}

function renderAIAssistant(initialConfig, initialConversations) {
    const container = document.getElementById("assistant-content");
    let conversations = Array.isArray(initialConversations) ? [...initialConversations] : [];
    let currentConversationId = null;

    const stack = document.createElement("div");
    stack.className = "section-stack";

    // ---- AI CONFIGURATION CARD ----
    const configCard = document.createElement("div");
    configCard.className = "card";

    const cfgHeader = document.createElement("div");
    cfgHeader.className = "section-header";
    const cfgTitleWrap = document.createElement("div");
    const cfgTitle = document.createElement("h2");
    cfgTitle.textContent = "Assistant Behavior & Instructions";
    const cfgSub = document.createElement("p");
    cfgSub.className = "muted";
    cfgSub.textContent =
        "Replies automatically use your Business Profile, Active Services, Knowledge Base, and recent chat history.";
    cfgTitleWrap.appendChild(cfgTitle);
    cfgTitleWrap.appendChild(cfgSub);
    cfgHeader.appendChild(cfgTitleWrap);
    configCard.appendChild(cfgHeader);

    const cfgAlert = document.createElement("div");
    cfgAlert.className = "alert hidden";
    configCard.appendChild(cfgAlert);

    const cfgForm = document.createElement("form");
    cfgForm.className = "stack-form";

    const toneSelect = document.createElement("select");
    toneSelect.id = "ai-tone";
    AI_TONE_OPTIONS.forEach((optVal) => {
        const opt = document.createElement("option");
        opt.value = optVal;
        opt.textContent = optVal;
        toneSelect.appendChild(opt);
    });
    toneSelect.value = AI_TONE_OPTIONS.includes(initialConfig.tone)
        ? initialConfig.tone
        : "Friendly";

    const langSelect = document.createElement("select");
    langSelect.id = "ai-language";
    AI_LANGUAGE_OPTIONS.forEach((optVal) => {
        const opt = document.createElement("option");
        opt.value = optVal;
        opt.textContent = optVal;
        langSelect.appendChild(opt);
    });
    langSelect.value = AI_LANGUAGE_OPTIONS.includes(initialConfig.language)
        ? initialConfig.language
        : "English";

    const cfgRow = document.createElement("div");
    cfgRow.className = "form-grid-2";
    cfgRow.appendChild(createFormField("Communication Tone", toneSelect));
    cfgRow.appendChild(createFormField("Response Language", langSelect));
    cfgForm.appendChild(cfgRow);

    const instrInput = document.createElement("textarea");
    instrInput.id = "ai-instructions";
    instrInput.rows = 2;
    instrInput.placeholder = "Example: Always greet customers politely and suggest booking a call.";
    instrInput.value = initialConfig.custom_instructions || "";
    cfgForm.appendChild(createFormField("Custom AI Instructions", instrInput));

    const cfgActions = document.createElement("div");
    cfgActions.className = "action-row";
    const saveCfgBtn = document.createElement("button");
    saveCfgBtn.type = "submit";
    saveCfgBtn.className = "btn btn-secondary btn-sm";
    saveCfgBtn.textContent = "Save AI Settings";
    cfgActions.appendChild(saveCfgBtn);
    cfgForm.appendChild(cfgActions);
    configCard.appendChild(cfgForm);

    stack.appendChild(configCard);

    // ---- CHAT WORKSPACE ----
    const workspace = document.createElement("div");
    workspace.className = "chat-workspace";

    // Sidebar
    const chatSidebar = document.createElement("aside");
    chatSidebar.className = "chat-sidebar";

    const newChatBtn = document.createElement("button");
    newChatBtn.type = "button";
    newChatBtn.className = "btn btn-primary btn-block";
    newChatBtn.textContent = "+ New Chat";

    const convHeading = document.createElement("h3");
    convHeading.textContent = "Saved Conversations";

    const convList = document.createElement("div");
    convList.className = "conversation-list";

    chatSidebar.appendChild(newChatBtn);
    chatSidebar.appendChild(convHeading);
    chatSidebar.appendChild(convList);

    // Main Chat Panel
    const chatPanel = document.createElement("div");
    chatPanel.className = "card chat-panel";

    const chatHeader = document.createElement("div");
    chatHeader.className = "chat-header";

    const chatTitleWrap = document.createElement("div");
    const chatTitle = document.createElement("h2");
    chatTitle.textContent = "BizPilot AI Assistant";
    const chatSubtitle = document.createElement("p");
    chatSubtitle.className = "muted";
    chatSubtitle.textContent = "New conversation";
    chatTitleWrap.appendChild(chatTitle);
    chatTitleWrap.appendChild(chatSubtitle);

    const pillRow = document.createElement("div");
    pillRow.className = "action-row";
    const tonePill = document.createElement("span");
    tonePill.className = "badge badge-new";
    const langPill = document.createElement("span");
    langPill.className = "badge badge-neutral";

    function syncChatHeaderPills() {
        tonePill.textContent = toneSelect.value;
        langPill.textContent = langSelect.value;
    }
    syncChatHeaderPills();
    toneSelect.addEventListener("change", syncChatHeaderPills);
    langSelect.addEventListener("change", syncChatHeaderPills);

    pillRow.appendChild(tonePill);
    pillRow.appendChild(langPill);

    chatHeader.appendChild(chatTitleWrap);
    chatHeader.appendChild(pillRow);

    const messagesBox = document.createElement("div");
    messagesBox.className = "chat-messages";

    const chatAlert = document.createElement("div");
    chatAlert.className = "alert hidden";

    const composer = document.createElement("form");
    composer.className = "chat-composer";

    const chatInput = document.createElement("textarea");
    chatInput.id = "assistant-chat-input";
    chatInput.rows = 2;
    chatInput.placeholder = "Ask something using your business knowledge...";
    chatInput.required = true;

    const sendBtn = document.createElement("button");
    sendBtn.type = "submit";
    sendBtn.className = "btn btn-primary";
    sendBtn.textContent = "Send";

    composer.appendChild(chatInput);
    composer.appendChild(sendBtn);

    chatPanel.appendChild(chatHeader);
    chatPanel.appendChild(messagesBox);
    chatPanel.appendChild(chatAlert);
    chatPanel.appendChild(composer);

    workspace.appendChild(chatSidebar);
    workspace.appendChild(chatPanel);
    stack.appendChild(workspace);
    container.replaceChildren(stack);

    function appendMessageBubble(senderType, content) {
        const bubble = document.createElement("div");
        const isAssistant = senderType === "assistant";
        bubble.className = `chat-bubble ${isAssistant ? "chat-bubble-assistant" : "chat-bubble-user"}`;

        const sender = document.createElement("span");
        sender.className = "chat-bubble-header";
        sender.textContent = isAssistant ? "BizPilot AI" : "You";

        const body = document.createElement("div");
        body.textContent = content;

        bubble.appendChild(sender);
        bubble.appendChild(body);
        messagesBox.appendChild(bubble);
        messagesBox.scrollTop = messagesBox.scrollHeight;
    }

    function renderWelcomeBubble() {
        messagesBox.replaceChildren();
        appendMessageBubble(
            "assistant",
            "Hello! Start typing below to test your AI assistant with your business profile, active services, and knowledge base."
        );
        chatSubtitle.textContent = "New conversation";
    }

    function renderConversationsList() {
        convList.replaceChildren();
        if (conversations.length === 0) {
            const empty = document.createElement("div");
            empty.className = "state-empty";
            empty.textContent = "No conversations yet.";
            convList.appendChild(empty);
            return;
        }

        conversations.forEach((conv) => {
            const item = document.createElement("button");
            item.type = "button";
            item.className = `conversation-item ${conv.id === currentConversationId ? "active" : ""}`;

            const label = document.createElement("span");
            label.className = "conversation-title";
            label.textContent = conv.visitor_name || `Conversation ${String(conv.id).slice(0, 8)}`;

            const dateEl = document.createElement("span");
            dateEl.className = "conversation-date";
            dateEl.textContent = formatDateTime(conv.created_at);

            item.appendChild(label);
            item.appendChild(dateEl);
            item.addEventListener("click", () => selectConversation(conv));
            convList.appendChild(item);
        });
    }

    async function selectConversation(conv) {
        hideAlert(chatAlert);
        currentConversationId = conv.id;
        renderConversationsList();
        chatSubtitle.textContent = `Conversation • ${formatDateTime(conv.created_at)}`;

        const loadingEl = document.createElement("div");
        loadingEl.className = "muted";
        loadingEl.textContent = "Loading messages...";
        messagesBox.replaceChildren(loadingEl);

        try {
            const data = await apiFetch(`/conversations/${conv.id}/messages`);
            const msgs = data.messages || [];
            messagesBox.replaceChildren();
            if (msgs.length === 0) {
                const empty = document.createElement("div");
                empty.className = "muted";
                empty.textContent = "No messages in this conversation yet.";
                messagesBox.appendChild(empty);
            } else {
                msgs.forEach((m) => appendMessageBubble(m.sender_type, m.message_content));
            }
        } catch (error) {
            if (error.message === "Session expired") return;
            messagesBox.replaceChildren();
            showAlert(chatAlert, error.message, "error");
        }
    }

    newChatBtn.addEventListener("click", () => {
        currentConversationId = null;
        hideAlert(chatAlert);
        renderConversationsList();
        renderWelcomeBubble();
        chatInput.focus();
    });

    cfgForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        hideAlert(cfgAlert);

        saveCfgBtn.disabled = true;
        saveCfgBtn.textContent = "Saving...";

        try {
            const res = await apiFetch("/ai-config", {
                method: "PUT",
                body: JSON.stringify({
                    tone: toneSelect.value,
                    language: langSelect.value,
                    custom_instructions: instrInput.value.trim(),
                }),
            });
            syncChatHeaderPills();
            showAlert(cfgAlert, res.message || "AI configuration saved.", "success");
            showToast("AI settings saved.", "success");
        } catch (error) {
            if (error.message === "Session expired") return;
            showAlert(cfgAlert, error.message, "error");
        } finally {
            saveCfgBtn.disabled = false;
            saveCfgBtn.textContent = "Save AI Settings";
        }
    });

    chatInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            composer.requestSubmit();
        }
    });

    composer.addEventListener("submit", async (event) => {
        event.preventDefault();
        hideAlert(chatAlert);

        const message = chatInput.value.trim();
        if (!message) {
            showAlert(chatAlert, "Please enter a message.", "error");
            return;
        }

        if (!currentConversationId && messagesBox.children.length === 1) {
            // Keep welcome message or clear only placeholder
        }

        appendMessageBubble("user", message);
        chatInput.value = "";
        chatInput.disabled = true;
        sendBtn.disabled = true;
        sendBtn.textContent = "Thinking...";

        try {
            const res = await apiFetch("/chat", {
                method: "POST",
                body: JSON.stringify({
                    message,
                    conversation_id: currentConversationId,
                    tone: toneSelect.value,
                    language: langSelect.value,
                    custom_instructions: instrInput.value.trim(),
                }),
            });

            const wasNew = !currentConversationId;
            currentConversationId = res.conversation_id;
            appendMessageBubble("assistant", res.answer);

            if (wasNew) {
                try {
                    const updatedConvs = await apiFetch("/conversations");
                    conversations = updatedConvs.conversations || [];
                } catch {
                    conversations.unshift({
                        id: currentConversationId,
                        visitor_name: state.user?.email || "Conversation",
                        created_at: new Date().toISOString(),
                    });
                }
                renderConversationsList();
                chatSubtitle.textContent = "Active conversation";
            }
        } catch (error) {
            if (error.message === "Session expired") return;
            showAlert(chatAlert, error.message, "error");
        } finally {
            chatInput.disabled = false;
            sendBtn.disabled = false;
            sendBtn.textContent = "Send";
            chatInput.focus();
        }
    });

    renderConversationsList();
    renderWelcomeBubble();
}

// =====================================
// MODULE 5: KNOWLEDGE BASE
// =====================================

async function loadKnowledgeBase() {
    const container = document.getElementById("knowledge-content");
    setPageState("knowledge", "Loading knowledge base entries...", "loading");

    try {
        const data = await apiFetch("/knowledge-base");
        setPageState("knowledge", "");
        renderKnowledgeBase(data.entries || []);
    } catch (error) {
        if (error.message === "Session expired") return;
        setPageState("knowledge", `Could not load knowledge base: ${error.message}`, "error");

        const retryWrap = document.createElement("div");
        retryWrap.className = "state-empty";
        const msg = document.createElement("p");
        msg.className = "muted";
        msg.style.marginBottom = "12px";
        msg.textContent = "Unable to load knowledge base entries.";
        const retryBtn = document.createElement("button");
        retryBtn.type = "button";
        retryBtn.className = "btn btn-secondary btn-sm";
        retryBtn.textContent = "Try Again";
        retryBtn.addEventListener("click", loadKnowledgeBase);
        retryWrap.appendChild(msg);
        retryWrap.appendChild(retryBtn);
        container.replaceChildren(retryWrap);
    }
}

function renderKnowledgeBase(initialEntries) {
    const container = document.getElementById("knowledge-content");
    let entries = Array.isArray(initialEntries) ? [...initialEntries] : [];
    let editingId = null;

    const grid = document.createElement("div");
    grid.className = "split-grid";

    // ---- LEFT: ADD / EDIT FORM ----
    const formCard = document.createElement("div");
    formCard.className = "card";

    const formHeader = document.createElement("div");
    formHeader.className = "section-header";
    const fTitleWrap = document.createElement("div");
    const fTitle = document.createElement("h2");
    fTitle.textContent = "Add FAQ Entry";
    const fSub = document.createElement("p");
    fSub.className = "muted";
    fSub.textContent = "Your AI assistant uses these Q&As to answer customer enquiries.";
    fTitleWrap.appendChild(fTitle);
    fTitleWrap.appendChild(fSub);
    formHeader.appendChild(fTitleWrap);
    formCard.appendChild(formHeader);

    const formAlert = document.createElement("div");
    formAlert.className = "alert hidden";
    formCard.appendChild(formAlert);

    const form = document.createElement("form");
    form.className = "stack-form";

    const questionInput = document.createElement("input");
    questionInput.type = "text";
    questionInput.id = "kb-question";
    questionInput.placeholder = "e.g., What are your business hours?";
    questionInput.required = true;

    const answerInput = document.createElement("textarea");
    answerInput.id = "kb-answer";
    answerInput.rows = 5;
    answerInput.placeholder = "Enter the accurate answer for your business...";
    answerInput.required = true;

    form.appendChild(createFormField("Customer Question *", questionInput));
    form.appendChild(createFormField("Business Answer *", answerInput));

    const btnRow = document.createElement("div");
    btnRow.className = "action-row";

    const submitBtn = document.createElement("button");
    submitBtn.type = "submit";
    submitBtn.className = "btn btn-primary";
    submitBtn.textContent = "Add FAQ";

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn btn-ghost hidden";
    cancelBtn.textContent = "Cancel Edit";

    btnRow.appendChild(submitBtn);
    btnRow.appendChild(cancelBtn);
    form.appendChild(btnRow);
    formCard.appendChild(form);

    // ---- RIGHT: LIST & SEARCH ----
    const listCard = document.createElement("div");
    listCard.className = "card";

    const listHeader = document.createElement("div");
    listHeader.className = "section-header";
    const lTitleWrap = document.createElement("div");
    const lTitle = document.createElement("h2");
    lTitle.textContent = "Saved Knowledge Entries";
    const lSub = document.createElement("p");
    lSub.className = "muted";
    lTitleWrap.appendChild(lTitle);
    lTitleWrap.appendChild(lSub);

    const refreshBtn = document.createElement("button");
    refreshBtn.type = "button";
    refreshBtn.className = "btn btn-secondary btn-sm";
    refreshBtn.textContent = "Refresh";
    refreshBtn.addEventListener("click", loadKnowledgeBase);

    listHeader.appendChild(lTitleWrap);
    listHeader.appendChild(refreshBtn);
    listCard.appendChild(listHeader);

    const searchInput = document.createElement("input");
    searchInput.type = "search";
    searchInput.placeholder = "Search questions or answers...";
    listCard.appendChild(searchInput);

    const listWrap = document.createElement("div");
    listWrap.className = "item-list";
    listCard.appendChild(listWrap);

    function resetForm() {
        editingId = null;
        form.reset();
        fTitle.textContent = "Add FAQ Entry";
        submitBtn.textContent = "Add FAQ";
        cancelBtn.classList.add("hidden");
    }

    cancelBtn.addEventListener("click", () => {
        hideAlert(formAlert);
        resetForm();
    });

    function renderList() {
        const query = searchInput.value.trim().toLowerCase();
        const filtered = query
            ? entries.filter(
                  (e) =>
                      (e.question || "").toLowerCase().includes(query) ||
                      (e.answer || "").toLowerCase().includes(query)
              )
            : entries;

        lSub.textContent = `${filtered.length} of ${entries.length} entries`;
        listWrap.replaceChildren();

        if (entries.length === 0) {
            const empty = document.createElement("div");
            empty.className = "state-empty";
            empty.textContent = "No knowledge base entries yet. Add your first FAQ on the left.";
            listWrap.appendChild(empty);
            return;
        }

        if (filtered.length === 0) {
            const empty = document.createElement("div");
            empty.className = "state-empty";
            empty.textContent = "No FAQ entries match your search.";
            listWrap.appendChild(empty);
            return;
        }

        filtered.forEach((entry) => {
            const card = document.createElement("div");
            card.className = "item-card";

            const qEl = document.createElement("div");
            qEl.className = "item-title";
            qEl.textContent = entry.question;

            const aEl = document.createElement("p");
            aEl.className = "muted";
            aEl.style.whiteSpace = "pre-wrap";
            aEl.textContent = entry.answer;

            const actions = document.createElement("div");
            actions.className = "action-row";

            const editBtn = document.createElement("button");
            editBtn.type = "button";
            editBtn.className = "btn btn-secondary btn-sm";
            editBtn.textContent = "Edit";
            editBtn.addEventListener("click", () => {
                editingId = entry.id;
                questionInput.value = entry.question || "";
                answerInput.value = entry.answer || "";
                fTitle.textContent = "Edit FAQ Entry";
                submitBtn.textContent = "Update FAQ";
                cancelBtn.classList.remove("hidden");
                hideAlert(formAlert);
                questionInput.focus();
            });

            const deleteBtn = document.createElement("button");
            deleteBtn.type = "button";
            deleteBtn.className = "btn btn-danger btn-sm";
            deleteBtn.textContent = "Delete";
            deleteBtn.addEventListener("click", async () => {
                deleteBtn.disabled = true;
                try {
                    await apiFetch(`/knowledge-base/${entry.id}`, { method: "DELETE" });
                    entries = entries.filter((item) => item.id !== entry.id);
                    if (editingId === entry.id) resetForm();
                    renderList();
                    showToast("FAQ deleted.", "success");
                } catch (error) {
                    if (error.message === "Session expired") return;
                    showAlert(formAlert, error.message, "error");
                } finally {
                    deleteBtn.disabled = false;
                }
            });

            actions.appendChild(editBtn);
            actions.appendChild(deleteBtn);

            card.appendChild(qEl);
            card.appendChild(aEl);
            card.appendChild(actions);
            listWrap.appendChild(card);
        });
    }

    searchInput.addEventListener("input", renderList);

    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        hideAlert(formAlert);

        const question = questionInput.value.trim();
        const answer = answerInput.value.trim();
        if (!question || !answer) {
            showAlert(formAlert, "Both question and answer are required.", "error");
            return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = "Saving...";

        try {
            if (editingId) {
                const res = await apiFetch(`/knowledge-base/${editingId}`, {
                    method: "PUT",
                    body: JSON.stringify({ question, answer }),
                });
                entries = entries.map((item) =>
                    item.id === editingId ? res.entry : item
                );
                showAlert(formAlert, res.message || "FAQ updated.", "success");
                showToast("FAQ updated.", "success");
            } else {
                const res = await apiFetch("/knowledge-base", {
                    method: "POST",
                    body: JSON.stringify({ question, answer }),
                });
                entries.unshift(res.entry);
                showAlert(formAlert, res.message || "FAQ added.", "success");
                showToast("FAQ added.", "success");
            }
            resetForm();
            renderList();
        } catch (error) {
            if (error.message === "Session expired") return;
            showAlert(formAlert, error.message, "error");
            submitBtn.textContent = editingId ? "Update FAQ" : "Add FAQ";
        } finally {
            submitBtn.disabled = false;
        }
    });

    renderList();
    grid.appendChild(formCard);
    grid.appendChild(listCard);
    container.replaceChildren(grid);
}

// =====================================
// MODULE 8: SETTINGS
// =====================================

async function loadSettingsPage() {
    const container = document.getElementById("settings-content");
    setPageState("settings", "Loading organization settings...", "loading");

    try {
        const data = await apiFetch("/settings");
        setPageState("settings", "");
        renderSettingsPage(data.settings || {}, Boolean(data.persisted));
    } catch (error) {
        if (error.message === "Session expired") return;
        setPageState("settings", `Could not load settings: ${error.message}`, "error");

        const retryWrap = document.createElement("div");
        retryWrap.className = "state-empty";
        const msg = document.createElement("p");
        msg.className = "muted";
        msg.style.marginBottom = "12px";
        msg.textContent = "Unable to load organization settings.";
        const retryBtn = document.createElement("button");
        retryBtn.type = "button";
        retryBtn.className = "btn btn-secondary btn-sm";
        retryBtn.textContent = "Try Again";
        retryBtn.addEventListener("click", loadSettingsPage);
        retryWrap.appendChild(msg);
        retryWrap.appendChild(retryBtn);
        container.replaceChildren(retryWrap);
    }
}

function renderSettingsPage(settings, persisted) {
    const container = document.getElementById("settings-content");

    const card = document.createElement("div");
    card.className = "card";
    card.style.maxWidth = "720px";

    const header = document.createElement("div");
    header.className = "section-header";
    const titleWrap = document.createElement("div");
    const title = document.createElement("h2");
    title.textContent = "Platform & Organization Settings";
    const sub = document.createElement("p");
    sub.className = "muted";
    sub.textContent = persisted
        ? "Saved preferences for your organization."
        : "Using default preferences. Save to store settings for your organization.";
    titleWrap.appendChild(title);
    titleWrap.appendChild(sub);
    header.appendChild(titleWrap);
    card.appendChild(header);

    const alertEl = document.createElement("div");
    alertEl.className = "alert hidden";
    card.appendChild(alertEl);

    const form = document.createElement("form");
    form.className = "stack-form";

    const platformInput = document.createElement("input");
    platformInput.type = "text";
    platformInput.id = "settings-platform-name";
    platformInput.required = true;
    platformInput.value = settings.platform_name || "BizPilot AI";

    const adminEmailInput = document.createElement("input");
    adminEmailInput.type = "email";
    adminEmailInput.id = "settings-admin-email";
    adminEmailInput.placeholder = "admin@company.com";
    adminEmailInput.value = settings.admin_email || "";

    const row = document.createElement("div");
    row.className = "form-grid-2";
    row.appendChild(createFormField("Platform Name *", platformInput));
    row.appendChild(createFormField("Administrator Email", adminEmailInput));
    form.appendChild(row);

    const langSelect = document.createElement("select");
    langSelect.id = "settings-language";
    AI_LANGUAGE_OPTIONS.forEach((lang) => {
        const opt = document.createElement("option");
        opt.value = lang;
        opt.textContent = lang;
        langSelect.appendChild(opt);
    });
    langSelect.value = AI_LANGUAGE_OPTIONS.includes(settings.default_language)
        ? settings.default_language
        : "English";
    form.appendChild(createFormField("Default Language", langSelect));

    const notifLabel = document.createElement("label");
    notifLabel.className = "checkbox-row";
    const notifCheck = document.createElement("input");
    notifCheck.type = "checkbox";
    notifCheck.checked = settings.notifications_enabled !== false;
    const notifText = document.createElement("span");
    notifText.textContent = "Enable Notifications";
    notifLabel.appendChild(notifCheck);
    notifLabel.appendChild(notifText);
    form.appendChild(notifLabel);

    const actions = document.createElement("div");
    actions.className = "action-row";
    const saveBtn = document.createElement("button");
    saveBtn.type = "submit";
    saveBtn.className = "btn btn-primary";
    saveBtn.textContent = "Save Settings";
    actions.appendChild(saveBtn);
    form.appendChild(actions);

    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        hideAlert(alertEl);

        const payload = {
            platform_name: platformInput.value.trim(),
            admin_email: adminEmailInput.value.trim(),
            default_language: langSelect.value,
            notifications_enabled: notifCheck.checked,
        };

        if (!payload.platform_name) {
            showAlert(alertEl, "Platform name is required.", "error");
            return;
        }

        saveBtn.disabled = true;
        saveBtn.textContent = "Saving...";

        try {
            const res = await apiFetch("/settings", {
                method: "PUT",
                body: JSON.stringify(payload),
            });
            sub.textContent = "Saved preferences for your organization.";
            showAlert(alertEl, res.message || "Settings saved successfully.", "success");
            showToast("Settings saved.", "success");
        } catch (error) {
            if (error.message === "Session expired") return;
            showAlert(alertEl, error.message, "error");
        } finally {
            saveBtn.disabled = false;
            saveBtn.textContent = "Save Settings";
        }
    });

    card.appendChild(form);
    container.replaceChildren(card);
}

// =====================================
// MODULE 6: LEAD MANAGEMENT
// =====================================

const LEAD_STATUSES = ["new", "contacted", "converted", "lost"];

async function loadLeadsPage() {
    const container = document.getElementById("leads-content");
    setPageState("leads", "Loading customer leads...", "loading");

    try {
        const data = await apiFetch("/leads");
        setPageState("leads", "");
        renderLeadsPage(data.leads || []);
    } catch (error) {
        if (error.message === "Session expired") return;
        setPageState("leads", `Could not load leads: ${error.message}`, "error");

        const retryWrap = document.createElement("div");
        retryWrap.className = "state-empty";
        const msg = document.createElement("p");
        msg.className = "muted";
        msg.style.marginBottom = "12px";
        msg.textContent = "Unable to load leads right now.";
        const retryBtn = document.createElement("button");
        retryBtn.type = "button";
        retryBtn.className = "btn btn-secondary btn-sm";
        retryBtn.textContent = "Try Again";
        retryBtn.addEventListener("click", loadLeadsPage);
        retryWrap.appendChild(msg);
        retryWrap.appendChild(retryBtn);
        container.replaceChildren(retryWrap);
    }
}

function renderLeadsPage(initialLeads) {
    const container = document.getElementById("leads-content");
    let leads = Array.isArray(initialLeads) ? [...initialLeads] : [];
    let selectedLead = leads[0] || null;
    let searchTimer = null;

    const stack = document.createElement("div");
    stack.className = "section-stack";

    // ---- ADD LEAD CARD ----
    const addCard = document.createElement("div");
    addCard.className = "card";

    const addHeader = document.createElement("div");
    addHeader.className = "section-header";
    const addTitleWrap = document.createElement("div");
    const addTitle = document.createElement("h2");
    addTitle.textContent = "Add New Lead";
    const addSub = document.createElement("p");
    addSub.className = "muted";
    addSub.textContent = "Provide customer name and at least an email address or phone number.";
    addTitleWrap.appendChild(addTitle);
    addTitleWrap.appendChild(addSub);
    addHeader.appendChild(addTitleWrap);
    addCard.appendChild(addHeader);

    const addAlert = document.createElement("div");
    addAlert.className = "alert hidden";
    addCard.appendChild(addAlert);

    const automationBannerWrap = document.createElement("div");
    addCard.appendChild(automationBannerWrap);

    const leadForm = document.createElement("form");
    leadForm.className = "stack-form";

    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.id = "lead-name";
    nameInput.placeholder = "Priya Sharma";
    nameInput.required = true;

    const serviceInput = document.createElement("input");
    serviceInput.type = "text";
    serviceInput.id = "lead-service";
    serviceInput.placeholder = "Web Development";

    const row1 = document.createElement("div");
    row1.className = "form-grid-2";
    row1.appendChild(createFormField("Customer Name *", nameInput));
    row1.appendChild(createFormField("Interested Service", serviceInput));
    leadForm.appendChild(row1);

    const emailInput = document.createElement("input");
    emailInput.type = "email";
    emailInput.id = "lead-email";
    emailInput.placeholder = "customer@example.com";

    const phoneInput = document.createElement("input");
    phoneInput.type = "text";
    phoneInput.id = "lead-phone";
    phoneInput.placeholder = "+91 9876543210";

    const row2 = document.createElement("div");
    row2.className = "form-grid-2";
    row2.appendChild(createFormField("Customer Email", emailInput));
    row2.appendChild(createFormField("Customer Phone", phoneInput));
    leadForm.appendChild(row2);

    const msgInput = document.createElement("textarea");
    msgInput.id = "lead-message";
    msgInput.rows = 3;
    msgInput.placeholder = "Customer enquiry notes...";
    leadForm.appendChild(createFormField("Customer Message", msgInput));

    const addBtn = document.createElement("button");
    addBtn.type = "submit";
    addBtn.className = "btn btn-primary";
    addBtn.textContent = "Add Lead";
    leadForm.appendChild(addBtn);
    addCard.appendChild(leadForm);

    stack.appendChild(addCard);

    // ---- DIRECTORY CARD ----
    const dirCard = document.createElement("div");
    dirCard.className = "card";

    const dirHeader = document.createElement("div");
    dirHeader.className = "section-header";
    const dirTitleWrap = document.createElement("div");
    const dirTitle = document.createElement("h2");
    dirTitle.textContent = "All Leads";
    const dirSub = document.createElement("p");
    dirSub.className = "muted";
    dirTitleWrap.appendChild(dirTitle);
    dirTitleWrap.appendChild(dirSub);

    const refreshBtn = document.createElement("button");
    refreshBtn.type = "button";
    refreshBtn.className = "btn btn-secondary btn-sm";
    refreshBtn.textContent = "Refresh";

    dirHeader.appendChild(dirTitleWrap);
    dirHeader.appendChild(refreshBtn);
    dirCard.appendChild(dirHeader);

    const filterBar = document.createElement("div");
    filterBar.className = "filter-bar";

    const searchInput = document.createElement("input");
    searchInput.type = "search";
    searchInput.placeholder = "Search by name, email, phone, or service...";

    const statusSelect = document.createElement("select");
    ["All", ...LEAD_STATUSES].forEach((st) => {
        const opt = document.createElement("option");
        opt.value = st;
        opt.textContent = st === "All" ? "All Statuses" : st;
        statusSelect.appendChild(opt);
    });

    filterBar.appendChild(searchInput);
    filterBar.appendChild(statusSelect);
    dirCard.appendChild(filterBar);

    const dirAlert = document.createElement("div");
    dirAlert.className = "alert hidden";
    dirCard.appendChild(dirAlert);

    const tableRegion = document.createElement("div");
    dirCard.appendChild(tableRegion);

    stack.appendChild(dirCard);

    // ---- DETAIL CARD ----
    const detailCard = document.createElement("div");
    detailCard.className = "card";
    stack.appendChild(detailCard);

    container.replaceChildren(stack);

    function renderDetailCard() {
        detailCard.replaceChildren();
        const heading = document.createElement("h2");
        heading.textContent = "Lead Details";
        heading.style.fontSize = "17px";
        heading.style.marginBottom = "8px";
        detailCard.appendChild(heading);

        if (!selectedLead) {
            const empty = document.createElement("p");
            empty.className = "muted";
            empty.textContent = "Select a lead from the table above to inspect full details.";
            detailCard.appendChild(empty);
            return;
        }

        const grid = document.createElement("div");
        grid.className = "detail-grid";

        const fields = [
            ["Customer Name", selectedLead.customer_name || "—"],
            ["Email", selectedLead.customer_email || "—"],
            ["Phone", selectedLead.customer_phone || "—"],
            ["Interested Service", selectedLead.service_name || "—"],
            ["Status", selectedLead.status || "new"],
            ["Created At", formatDateTime(selectedLead.created_at)],
        ];

        fields.forEach(([labelText, valueText]) => {
            const box = document.createElement("div");
            box.className = "detail-item";
            const lbl = document.createElement("span");
            lbl.className = "detail-label";
            lbl.textContent = labelText;
            const val = document.createElement("div");
            val.className = "detail-value";
            val.textContent = valueText;
            box.appendChild(lbl);
            box.appendChild(val);
            grid.appendChild(box);
        });

        detailCard.appendChild(grid);

        const msgBox = document.createElement("div");
        msgBox.className = "detail-item";
        msgBox.style.marginTop = "12px";
        const msgLbl = document.createElement("span");
        msgLbl.className = "detail-label";
        msgLbl.textContent = "Customer Message";
        const msgVal = document.createElement("div");
        msgVal.className = "detail-value";
        msgVal.style.whiteSpace = "pre-wrap";
        msgVal.textContent = selectedLead.message || "No message provided.";
        msgBox.appendChild(msgLbl);
        msgBox.appendChild(msgVal);
        detailCard.appendChild(msgBox);
    }

    function renderTable() {
        dirSub.textContent = `${leads.length} lead${leads.length === 1 ? "" : "s"} shown`;
        tableRegion.replaceChildren();

        if (leads.length === 0) {
            const empty = document.createElement("div");
            empty.className = "state-empty";
            empty.textContent =
                searchInput.value.trim() || statusSelect.value !== "All"
                    ? "No leads match your current search or filter."
                    : "No leads saved yet. Add your first lead above.";
            tableRegion.appendChild(empty);
            renderDetailCard();
            return;
        }

        const tableWrap = document.createElement("div");
        tableWrap.className = "table-wrap";

        const table = document.createElement("table");
        table.className = "data-table";

        const thead = document.createElement("thead");
        const headRow = document.createElement("tr");
        ["Customer", "Contact", "Service", "Status", "Created", "Action"].forEach((col) => {
            const th = document.createElement("th");
            th.textContent = col;
            headRow.appendChild(th);
        });
        thead.appendChild(headRow);

        const tbody = document.createElement("tbody");
        leads.forEach((lead) => {
            const tr = document.createElement("tr");

            const tdName = document.createElement("td");
            tdName.textContent = lead.customer_name || "—";

            const tdContact = document.createElement("td");
            tdContact.textContent = lead.customer_email || lead.customer_phone || "—";

            const tdService = document.createElement("td");
            tdService.textContent = lead.service_name || "—";

            const tdStatus = document.createElement("td");
            const rowSelect = document.createElement("select");
            rowSelect.className = "inline-select";
            LEAD_STATUSES.forEach((st) => {
                const opt = document.createElement("option");
                opt.value = st;
                opt.textContent = st;
                rowSelect.appendChild(opt);
            });
            rowSelect.value = LEAD_STATUSES.includes(lead.status) ? lead.status : "new";

            rowSelect.addEventListener("change", async () => {
                const previousStatus = lead.status;
                const nextStatus = rowSelect.value;
                rowSelect.disabled = true;
                hideAlert(dirAlert);
                try {
                    const res = await apiFetch(`/leads/${lead.id}/status`, {
                        method: "PATCH",
                        body: JSON.stringify({ status: nextStatus }),
                    });
                    lead.status = res.lead?.status || nextStatus;
                    if (selectedLead && selectedLead.id === lead.id) {
                        selectedLead.status = lead.status;
                        renderDetailCard();
                    }
                    showToast(`Lead status updated to "${lead.status}".`, "success");
                } catch (error) {
                    if (error.message === "Session expired") return;
                    rowSelect.value = previousStatus;
                    showAlert(dirAlert, error.message, "error");
                } finally {
                    rowSelect.disabled = false;
                }
            });
            tdStatus.appendChild(rowSelect);

            const tdDate = document.createElement("td");
            tdDate.textContent = formatDateTime(lead.created_at);

            const tdAction = document.createElement("td");
            const viewBtn = document.createElement("button");
            viewBtn.type = "button";
            viewBtn.className = "btn btn-secondary btn-sm";
            viewBtn.textContent = "Details";
            viewBtn.addEventListener("click", () => {
                selectedLead = lead;
                renderDetailCard();
            });
            tdAction.appendChild(viewBtn);

            tr.appendChild(tdName);
            tr.appendChild(tdContact);
            tr.appendChild(tdService);
            tr.appendChild(tdStatus);
            tr.appendChild(tdDate);
            tr.appendChild(tdAction);
            tbody.appendChild(tr);
        });

        table.appendChild(thead);
        table.appendChild(tbody);
        tableWrap.appendChild(table);
        tableRegion.appendChild(tableWrap);
        renderDetailCard();
    }

    async function fetchFilteredLeads() {
        hideAlert(dirAlert);
        dirSub.textContent = "Filtering leads...";
        const params = new URLSearchParams();
        if (searchInput.value.trim()) params.set("search", searchInput.value.trim());
        if (statusSelect.value && statusSelect.value !== "All") {
            params.set("status", statusSelect.value);
        }
        const qs = params.toString();

        try {
            const data = await apiFetch(`/leads${qs ? `?${qs}` : ""}`);
            leads = data.leads || [];
            if (selectedLead) {
                selectedLead = leads.find((l) => l.id === selectedLead.id) || leads[0] || null;
            } else {
                selectedLead = leads[0] || null;
            }
            renderTable();
        } catch (error) {
            if (error.message === "Session expired") return;
            showAlert(dirAlert, error.message, "error");
            dirSub.textContent = "Error loading leads";
        }
    }

    searchInput.addEventListener("input", () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(fetchFilteredLeads, 250);
    });
    statusSelect.addEventListener("change", fetchFilteredLeads);
    refreshBtn.addEventListener("click", fetchFilteredLeads);

    leadForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        hideAlert(addAlert);
        automationBannerWrap.replaceChildren();

        const payload = {
            customer_name: nameInput.value.trim(),
            customer_email: emailInput.value.trim(),
            customer_phone: phoneInput.value.trim(),
            service_name: serviceInput.value.trim(),
            message: msgInput.value.trim(),
        };

        if (!payload.customer_name) {
            showAlert(addAlert, "Customer name is required.", "error");
            return;
        }
        if (!payload.customer_email && !payload.customer_phone) {
            showAlert(addAlert, "Please enter at least an email or phone number.", "error");
            return;
        }

        addBtn.disabled = true;
        addBtn.textContent = "Saving...";

        try {
            const res = await apiFetch("/leads", {
                method: "POST",
                body: JSON.stringify(payload),
            });

            leadForm.reset();
            showAlert(addAlert, res.message || "Lead saved successfully.", "success");
            showToast("Lead added successfully.", "success");

            const notifications = Array.isArray(res.notifications) ? res.notifications : [];
            notifications.forEach((n) => {
                const toastType =
                    n.type === "success" || n.type === "warning" || n.type === "error"
                        ? n.type
                        : "info";
                showToast(n.message, toastType);

                const banner = document.createElement("div");
                banner.className = `alert alert-${toastType}`;
                banner.textContent = n.message;
                automationBannerWrap.appendChild(banner);
            });

            selectedLead = res.lead || null;
            await fetchFilteredLeads();
        } catch (error) {
            if (error.message === "Session expired") return;
            showAlert(addAlert, error.message, "error");
        } finally {
            addBtn.disabled = false;
            addBtn.textContent = "Add Lead";
        }
    });

    renderTable();
}

// =====================================
// MODULE 7: AUTOMATION
// =====================================

const AUTOMATION_TRIGGERS = [
    "New Lead Received",
    "New Conversation Started",
    "Customer Message Received",
];

const AUTOMATION_ACTIONS = [
    "Display Success Notification",
    "Mark Lead as New",
    "Send Email Notification",
];

async function loadAutomationPage() {
    const container = document.getElementById("automation-content");
    setPageState("automation", "Loading automation rules...", "loading");

    try {
        const data = await apiFetch("/automation-rules");
        setPageState("automation", "");
        renderAutomationPage(data.rules || []);
    } catch (error) {
        if (error.message === "Session expired") return;
        setPageState("automation", `Could not load automation rules: ${error.message}`, "error");

        const retryWrap = document.createElement("div");
        retryWrap.className = "state-empty";
        const msg = document.createElement("p");
        msg.className = "muted";
        msg.style.marginBottom = "12px";
        msg.textContent = "Unable to load automation rules.";
        const retryBtn = document.createElement("button");
        retryBtn.type = "button";
        retryBtn.className = "btn btn-secondary btn-sm";
        retryBtn.textContent = "Try Again";
        retryBtn.addEventListener("click", loadAutomationPage);
        retryWrap.appendChild(msg);
        retryWrap.appendChild(retryBtn);
        container.replaceChildren(retryWrap);
    }
}

function renderAutomationPage(initialRules) {
    const container = document.getElementById("automation-content");
    let rules = Array.isArray(initialRules) ? [...initialRules] : [];

    const grid = document.createElement("div");
    grid.className = "split-grid";

    // ---- LEFT: CREATE RULE ----
    const formCard = document.createElement("div");
    formCard.className = "card";

    const fHeader = document.createElement("div");
    fHeader.className = "section-header";
    const fTitleWrap = document.createElement("div");
    const fTitle = document.createElement("h2");
    fTitle.textContent = "Create Automation Rule";
    const fSub = document.createElement("p");
    fSub.className = "muted";
    fSub.textContent = "Active 'New Lead Received' rules execute automatically when a lead is added.";
    fTitleWrap.appendChild(fTitle);
    fTitleWrap.appendChild(fSub);
    fHeader.appendChild(fTitleWrap);
    formCard.appendChild(fHeader);

    const formAlert = document.createElement("div");
    formAlert.className = "alert hidden";
    formCard.appendChild(formAlert);

    const form = document.createElement("form");
    form.className = "stack-form";

    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.id = "auto-rule-name";
    nameInput.placeholder = "e.g., New Lead Notification";
    nameInput.required = true;

    const triggerSelect = document.createElement("select");
    triggerSelect.id = "auto-trigger";
    AUTOMATION_TRIGGERS.forEach((t) => {
        const opt = document.createElement("option");
        opt.value = t;
        opt.textContent = t;
        triggerSelect.appendChild(opt);
    });

    const actionSelect = document.createElement("select");
    actionSelect.id = "auto-action";
    AUTOMATION_ACTIONS.forEach((a) => {
        const opt = document.createElement("option");
        opt.value = a;
        opt.textContent = a;
        actionSelect.appendChild(opt);
    });

    const enabledLabel = document.createElement("label");
    enabledLabel.className = "checkbox-row";
    const enabledCheck = document.createElement("input");
    enabledCheck.type = "checkbox";
    enabledCheck.checked = true;
    const enabledText = document.createElement("span");
    enabledText.textContent = "Enable Automation Rule";
    enabledLabel.appendChild(enabledCheck);
    enabledLabel.appendChild(enabledText);

    const submitBtn = document.createElement("button");
    submitBtn.type = "submit";
    submitBtn.className = "btn btn-primary";
    submitBtn.textContent = "Save Automation Rule";

    form.appendChild(createFormField("Rule Name *", nameInput));
    form.appendChild(createFormField("Trigger Event", triggerSelect));
    form.appendChild(createFormField("Action", actionSelect));
    form.appendChild(enabledLabel);
    form.appendChild(submitBtn);
    formCard.appendChild(form);

    // ---- RIGHT: RULES LIST ----
    const listCard = document.createElement("div");
    listCard.className = "card";

    const lHeader = document.createElement("div");
    lHeader.className = "section-header";
    const lTitleWrap = document.createElement("div");
    const lTitle = document.createElement("h2");
    lTitle.textContent = "Configured Rules";
    const lSub = document.createElement("p");
    lSub.className = "muted";
    lTitleWrap.appendChild(lTitle);
    lTitleWrap.appendChild(lSub);

    const refreshBtn = document.createElement("button");
    refreshBtn.type = "button";
    refreshBtn.className = "btn btn-secondary btn-sm";
    refreshBtn.textContent = "Refresh";
    refreshBtn.addEventListener("click", loadAutomationPage);

    lHeader.appendChild(lTitleWrap);
    lHeader.appendChild(refreshBtn);
    listCard.appendChild(lHeader);

    const listAlert = document.createElement("div");
    listAlert.className = "alert hidden";
    listCard.appendChild(listAlert);

    const listWrap = document.createElement("div");
    listWrap.className = "item-list";
    listCard.appendChild(listWrap);

    function renderRulesList() {
        const activeCount = rules.filter((r) => r.is_active).length;
        lSub.textContent = `${rules.length} total • ${activeCount} enabled`;
        listWrap.replaceChildren();

        if (rules.length === 0) {
            const empty = document.createElement("div");
            empty.className = "state-empty";
            empty.textContent = "No automation rules configured yet. Create your first rule on the left.";
            listWrap.appendChild(empty);
            return;
        }

        rules.forEach((rule) => {
            const card = document.createElement("div");
            card.className = "item-card";

            const top = document.createElement("div");
            top.className = "item-card-top";

            const info = document.createElement("div");
            const title = document.createElement("div");
            title.className = "item-title";
            title.textContent = rule.rule_name;

            const meta = document.createElement("div");
            meta.className = "item-meta";
            meta.textContent = `Trigger: ${rule.trigger_event} • Action: ${rule.action_type}`;

            info.appendChild(title);
            info.appendChild(meta);

            const badge = document.createElement("span");
            badge.className = `badge ${rule.is_active ? "badge-converted" : "badge-neutral"}`;
            badge.textContent = rule.is_active ? "Enabled" : "Disabled";

            top.appendChild(info);
            top.appendChild(badge);
            card.appendChild(top);

            const actions = document.createElement("div");
            actions.className = "action-row";

            const toggleBtn = document.createElement("button");
            toggleBtn.type = "button";
            toggleBtn.className = `btn btn-sm ${rule.is_active ? "btn-ghost" : "btn-primary"}`;
            toggleBtn.textContent = rule.is_active ? "Disable" : "Enable";
            toggleBtn.addEventListener("click", async () => {
                hideAlert(listAlert);
                toggleBtn.disabled = true;
                try {
                    const res = await apiFetch(`/automation-rules/${rule.id}`, {
                        method: "PATCH",
                        body: JSON.stringify({ is_active: !rule.is_active }),
                    });
                    rules = rules.map((r) => (r.id === rule.id ? res.rule : r));
                    renderRulesList();
                    showToast(
                        res.message || `Rule ${res.rule.is_active ? "enabled" : "disabled"}.`,
                        "info"
                    );
                } catch (error) {
                    if (error.message === "Session expired") return;
                    showAlert(listAlert, error.message, "error");
                } finally {
                    toggleBtn.disabled = false;
                }
            });

            actions.appendChild(toggleBtn);
            card.appendChild(actions);
            listWrap.appendChild(card);
        });
    }

    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        hideAlert(formAlert);

        const ruleName = nameInput.value.trim();
        if (!ruleName) {
            showAlert(formAlert, "Automation rule name is required.", "error");
            return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = "Saving...";

        try {
            const res = await apiFetch("/automation-rules", {
                method: "POST",
                body: JSON.stringify({
                    rule_name: ruleName,
                    trigger_event: triggerSelect.value,
                    action_type: actionSelect.value,
                    is_active: enabledCheck.checked,
                }),
            });
            rules.unshift(res.rule);
            form.reset();
            enabledCheck.checked = true;
            renderRulesList();
            showAlert(formAlert, res.message || "Automation rule created.", "success");
            showToast("Automation rule created.", "success");
        } catch (error) {
            if (error.message === "Session expired") return;
            showAlert(formAlert, error.message, "error");
        } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = "Save Automation Rule";
        }
    });

    renderRulesList();
    grid.appendChild(formCard);
    grid.appendChild(listCard);
    container.replaceChildren(grid);
}

// =====================================
// MODULE 8: SETTINGS
// =====================================

async function loadSettingsPage() {
    const container = document.getElementById("settings-content");
    setPageState("settings", "Loading organization settings...", "loading");

    try {
        const data = await apiFetch("/settings");
        setPageState("settings", "");
        renderSettingsPage(data.settings || {}, Boolean(data.persisted));
    } catch (error) {
        if (error.message === "Session expired") return;
        setPageState("settings", `Could not load settings: ${error.message}`, "error");

        const retryWrap = document.createElement("div");
        retryWrap.className = "state-empty";
        const msg = document.createElement("p");
        msg.className = "muted";
        msg.style.marginBottom = "12px";
        msg.textContent = "Unable to load organization settings.";
        const retryBtn = document.createElement("button");
        retryBtn.type = "button";
        retryBtn.className = "btn btn-secondary btn-sm";
        retryBtn.textContent = "Try Again";
        retryBtn.addEventListener("click", loadSettingsPage);
        retryWrap.appendChild(msg);
        retryWrap.appendChild(retryBtn);
        container.replaceChildren(retryWrap);
    }
}

function renderSettingsPage(settings, persisted) {
    const container = document.getElementById("settings-content");

    const card = document.createElement("div");
    card.className = "card";
    card.style.maxWidth = "720px";

    const header = document.createElement("div");
    header.className = "section-header";
    const titleWrap = document.createElement("div");
    const title = document.createElement("h2");
    title.textContent = "Platform & Organization Settings";
    const sub = document.createElement("p");
    sub.className = "muted";
    sub.textContent = persisted
        ? "Saved preferences for your organization."
        : "Using default preferences. Save to store settings for your organization.";
    titleWrap.appendChild(title);
    titleWrap.appendChild(sub);
    header.appendChild(titleWrap);
    card.appendChild(header);

    const alertEl = document.createElement("div");
    alertEl.className = "alert hidden";
    card.appendChild(alertEl);

    const form = document.createElement("form");
    form.className = "stack-form";

    const platformInput = document.createElement("input");
    platformInput.type = "text";
    platformInput.id = "settings-platform-name";
    platformInput.required = true;
    platformInput.value = settings.platform_name || "BizPilot AI";

    const adminEmailInput = document.createElement("input");
    adminEmailInput.type = "email";
    adminEmailInput.id = "settings-admin-email";
    adminEmailInput.placeholder = "admin@company.com";
    adminEmailInput.value = settings.admin_email || "";

    const row = document.createElement("div");
    row.className = "form-grid-2";
    row.appendChild(createFormField("Platform Name *", platformInput));
    row.appendChild(createFormField("Administrator Email", adminEmailInput));
    form.appendChild(row);

    const langSelect = document.createElement("select");
    langSelect.id = "settings-language";
    AI_LANGUAGE_OPTIONS.forEach((lang) => {
        const opt = document.createElement("option");
        opt.value = lang;
        opt.textContent = lang;
        langSelect.appendChild(opt);
    });
    langSelect.value = AI_LANGUAGE_OPTIONS.includes(settings.default_language)
        ? settings.default_language
        : "English";
    form.appendChild(createFormField("Default Language", langSelect));

    const notifLabel = document.createElement("label");
    notifLabel.className = "checkbox-row";
    const notifCheck = document.createElement("input");
    notifCheck.type = "checkbox";
    notifCheck.checked = settings.notifications_enabled !== false;
    const notifText = document.createElement("span");
    notifText.textContent = "Enable Notifications";
    notifLabel.appendChild(notifCheck);
    notifLabel.appendChild(notifText);
    form.appendChild(notifLabel);

    const actions = document.createElement("div");
    actions.className = "action-row";
    const saveBtn = document.createElement("button");
    saveBtn.type = "submit";
    saveBtn.className = "btn btn-primary";
    saveBtn.textContent = "Save Settings";
    actions.appendChild(saveBtn);
    form.appendChild(actions);

    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        hideAlert(alertEl);

        const payload = {
            platform_name: platformInput.value.trim(),
            admin_email: adminEmailInput.value.trim(),
            default_language: langSelect.value,
            notifications_enabled: notifCheck.checked,
        };

        if (!payload.platform_name) {
            showAlert(alertEl, "Platform name is required.", "error");
            return;
        }

        saveBtn.disabled = true;
        saveBtn.textContent = "Saving...";

        try {
            const res = await apiFetch("/settings", {
                method: "PUT",
                body: JSON.stringify(payload),
            });
            sub.textContent = "Saved preferences for your organization.";
            showAlert(alertEl, res.message || "Settings saved successfully.", "success");
            showToast("Settings saved.", "success");
        } catch (error) {
            if (error.message === "Session expired") return;
            showAlert(alertEl, error.message, "error");
        } finally {
            saveBtn.disabled = false;
            saveBtn.textContent = "Save Settings";
        }
    });

    card.appendChild(form);
    container.replaceChildren(card);
}

navButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
        navigateTo(btn.dataset.page);
    });
});

menuToggleBtn.addEventListener("click", openMobileSidebar);
sidebarCloseBtn.addEventListener("click", closeMobileSidebar);
sidebarBackdrop.addEventListener("click", closeMobileSidebar);

// Initialize session on page load
restoreSession();
