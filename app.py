from services.auth_service import create_authenticated_client
import streamlit as st
from services.ai_service import generate_response

st.set_page_config(
    page_title="BizPilot AI",
    page_icon="🤖",
    layout="wide"
)
# Login session
if "supabase_client" not in st.session_state:
    st.session_state.supabase_client = None

if "user" not in st.session_state:
    st.session_state.user = None

if "organization_id" not in st.session_state:
    st.session_state.organization_id = None

if "user_role" not in st.session_state:
    st.session_state.user_role = None


# Show login page if user is not logged in
if st.session_state.supabase_client is None:

    st.title("BizPilot AI - Login")

    with st.form("login_form"):
        email = st.text_input("Email")
        password = st.text_input("Password", type="password")
        submitted = st.form_submit_button("Login")

    if submitted:
        try:
            client, response = create_authenticated_client(email, password)

            user = response.user

            membership = (
                client.table("organization_members")
                .select("organization_id, role")
                .eq("user_id", user.id)
                .limit(1)
                .execute()
            )

            if not membership.data:
                st.error("No organization membership found.")
            else:
                st.session_state.supabase_client = client
                st.session_state.user = user
                st.session_state.organization_id = membership.data[0]["organization_id"]
                st.session_state.user_role = membership.data[0]["role"]

                st.rerun()

        except Exception:
            st.error("Login failed. Please check your credentials.")

    st.stop()

# Sidebar
st.sidebar.title("🤖 BizPilot AI")
st.sidebar.caption("Business Management Platform")
st.sidebar.write(f"Logged in: {st.session_state.user.email}")

if st.sidebar.button("Logout"):
    st.session_state.supabase_client = None
    st.session_state.user = None
    st.session_state.organization_id = None
    st.session_state.user_role = None
    st.rerun()

menu = st.sidebar.radio(
    "Navigation",
    [
        "Dashboard",
        "Business Configuration",
        "AI Assistant",
        "Knowledge Base",
        "Lead Management",
        "Automation",
        "Settings"
    ]
)


# Dashboard
if menu == "Dashboard":

    st.title("📊 Dashboard")
    st.write("Welcome to your BizPilot AI management platform.")

    client = st.session_state.supabase_client
    org_id = st.session_state.organization_id

    try:
        total_leads = len(
            client.table("leads")
            .select("id")
            .eq("organization_id", org_id)
            .execute().data
        )
        new_leads = len(
            client.table("leads")
            .select("id")
            .eq("organization_id", org_id)
            .eq("status", "new")
            .execute().data
        )
        total_knowledge = len(
            client.table("knowledge_base")
            .select("id")
            .eq("organization_id", org_id)
            .execute().data
        )

        total_conversations = len(
            client.table("conversations")
            .select("id")
            .eq("organization_id", org_id)
            .execute().data
        )

        active_businesses = len(
            client.table("business_profiles")
            .select("id")
            .eq("organization_id", org_id)
            .execute().data
        )

        automation_rules = len(
            client.table("automation_rules")
            .select("id")
            .eq("organization_id", org_id)
            .eq("is_active", True)
            .execute().data
        )

        col1, col2, col3, col4 = st.columns(4)

        col1.metric("Total Leads", total_leads)
        col2.metric("Conversations", total_conversations)
        col3.metric("Active Businesses", active_businesses)
        col4.metric("Active Automation Rules", automation_rules)

        col5, col6 = st.columns(2)

        col5.metric("New Leads", new_leads)
        col6.metric("Knowledge Base Entries", total_knowledge)

        st.divider()
        st.subheader("📋 Recent Leads")

        recent_leads = (
            client.table("leads")
            .select("customer_name, customer_email, status, created_at")
            .eq("organization_id", org_id)
            .order("created_at", desc=True)
            .limit(5)
            .execute()
        )

        if recent_leads.data:
            st.dataframe(
                recent_leads.data,
                use_container_width=True,
                hide_index=True
            )
        else:
            st.info("No leads found yet.")




    except Exception as e:
        st.error(f"Dashboard Error: {e}")

    st.divider()
    st.subheader("Getting Started")
    st.info("Your business platform is ready for configuration.")

# Business Configuration
elif menu == "Business Configuration":

    st.title("🏢 Business Configuration")
    st.write("Add and configure a business.")

    with st.form("business_form"):

        business_name = st.text_input("Business Name")

        industry = st.selectbox(
            "Industry",
            [
                "Retail",
                "Education",
                "Healthcare",
                "Technology",
                "Restaurant",
                "Real Estate",
                "Other"
            ]
        )

        description = st.text_area("Business Description")

        email = st.text_input("Business Email")
        phone = st.text_input("Business Phone")
        website = st.text_input("Business Website")
        st.divider()

        st.subheader("Business Services")

        services_text = st.text_area(
            "Enter services (one service per line)",
            placeholder="Web Development\nMobile App Development\nTechnical Support"
        )
        
        submitted = st.form_submit_button("Save Business")

        
        if submitted:

            if business_name.strip() and description.strip():

                try:
                    client = st.session_state.supabase_client
                    org_id = st.session_state.organization_id

                    data = {
                            "organization_id": org_id,
                            "business_name": business_name,
                            "industry": industry,
                            "business_email": email,
                            "business_phone": phone,
                            "website": website,
                            "address": "",
                            "description": description
                    }

                    existing = (
                        client.table("business_profiles")
                        .select("id")
                        .eq("organization_id", org_id)
                        .limit(1)
                        .execute()
                    )

                    if existing.data:
                        client.table("business_profiles").update(
                            data
                        ).eq(
                            "id", existing.data[0]["id"]
                        ).execute()
                    else:
                        client.table("business_profiles").insert(
                            data
                        ).execute()

                    st.success("Business configuration saved successfully!")

                    # Save business services
                    service_list = [
                        s.strip()
                        for s in services_text.split("\n")
                        if s.strip()
                    ]

                    for service in service_list:
                        existing_service = (
                            client.table("services")
                            .select("id")
                            .eq("organization_id", org_id)
                            .eq("service_name", service)
                            .limit(1)
                            .execute()
                        )

                        service_data = {
                            "organization_id": org_id,
                            "service_name": service,
                            "description": "",
                            "is_active": True
                        }

                        if existing_service.data:
                            client.table("services").update(
                                service_data
                            ).eq(
                                "id", existing_service.data[0]["id"]
                            ).execute()
                        else:
                            client.table("services").insert(
                                service_data
                            ).execute()


                    st.write("Business Name:", business_name)
                    st.write("Industry:", industry)
                    st.write("Email:", email)
                    st.write("Phone:", phone)
                    st.write("Website:", website)

                except Exception as e:
                    st.error(f"Database error: {e}")

            else:
                st.error("Please enter the business name and description.")




# AI Assistant
elif menu == "AI Assistant":

    st.title("🤖 AI Assistant")
    st.write("Configure your business AI assistant.")

    client = st.session_state.supabase_client
    org_id = st.session_state.organization_id

    # Initialize session state
    if "chat_history" not in st.session_state:
        st.session_state.chat_history = []

    if "conversation_id" not in st.session_state:
        st.session_state.conversation_id = None

    if "selected_messages" not in st.session_state:
        st.session_state.selected_messages = []

    # Load existing AI configuration
    try:
        config_result = (
            client.table("ai_configurations")
            .select("*")
            .eq("organization_id", org_id)
            .limit(1)
            .execute()
        )

        saved_config = (
            config_result.data[0]
            if config_result.data
            else {}
        )

    except Exception as e:
        st.error(f"Could not load AI settings: {e}")
        saved_config = {}

    st.subheader("Communication Settings")

    tone_options = ["Friendly", "Professional", "Casual"]
    language_options = ["English", "Hindi", "Marathi"]

    saved_tone = saved_config.get("tone", "Friendly")
    saved_language = saved_config.get("language", "English")
    saved_instructions = saved_config.get("custom_instructions", "")

    tone = st.selectbox(
        "Choose Communication Tone",
        tone_options,
        index=tone_options.index(saved_tone)
        if saved_tone in tone_options else 0
    )

    language = st.selectbox(
        "Choose Assistant Language",
        language_options,
        index=language_options.index(saved_language)
        if saved_language in language_options else 0
    )

    instructions = st.text_area(
        "Custom AI Instructions",
        value=saved_instructions,
        placeholder="Example: Always greet customers politely."
    )

    if st.button("Save Configuration"):

        try:
            config_data = {
                "organization_id": org_id,
                "tone": tone,
                "language": language,
                "custom_instructions": instructions
            }

            existing = (
                client.table("ai_configurations")
                .select("id")
                .eq("organization_id", org_id)
                .limit(1)
                .execute()
            )

            if existing.data:

                client.table("ai_configurations").update(
                    config_data
                ).eq(
                    "id", existing.data[0]["id"]
                ).eq(
                    "organization_id", org_id
                ).execute()

            else:

                client.table("ai_configurations").insert(
                    config_data
                ).execute()

            st.success("AI Configuration saved successfully!")

        except Exception as e:
            st.error(f"Configuration save error: {e}")

    st.divider()

    # Previous Conversations
    st.subheader("📚 Previous Conversations")

    try:
        history_result = (
            client.table("conversations")
            .select("*")
            .eq("organization_id", org_id)
            .order("created_at", desc=True)
            .execute()
        )

        for conversation in history_result.data:

            if st.button(
                f"📩 {conversation['visitor_name']} - {conversation['created_at']}",
                key=f"conversation_{conversation['id']}"
            ):

                messages_result = (
                    client.table("messages")
                    .select("sender_type, message_content, created_at")
                    .eq("conversation_id", conversation["id"])
                    .eq("organization_id", org_id)
                    .order("created_at")
                    .execute()
                )

                st.session_state.selected_messages = messages_result.data

                st.session_state.conversation_id = conversation["id"]

        if st.session_state.selected_messages:

            st.subheader("Selected Conversation")

            for message in st.session_state.selected_messages:

                role = (
                    "user"
                    if message["sender_type"] == "user"
                    else "assistant"
                )

                with st.chat_message(role):
                    st.markdown(message["message_content"])

    except Exception as e:
        st.error(f"Could not load conversations: {e}")

    st.divider()

    # New Chat
    if st.button("➕ Start New Chat"):

        st.session_state.conversation_id = None
        st.session_state.chat_history = []
        st.session_state.selected_messages = []

        st.rerun()

    st.subheader("💬 Chat with Your AI Assistant")

    # Display current chat history
    for message in st.session_state.chat_history:

        with st.chat_message(message["role"]):
            st.markdown(message["content"])

    user_prompt = st.chat_input("Type your message here...")

    if user_prompt:

        try:
            # Create conversation if needed
            if not st.session_state.conversation_id:

                conversation_data = {
                    "organization_id": org_id,
                    "visitor_name": st.session_state.user.email,
                    "visitor_email": st.session_state.user.email
                }

                result = (
                    client.table("conversations")
                    .insert(conversation_data)
                    .execute()
                )

                st.session_state.conversation_id = result.data[0]["id"]

            # Save user message
            client.table("messages").insert({
                "organization_id": org_id,
                "conversation_id": st.session_state.conversation_id,
                "sender_type": "user",
                "message_content": user_prompt
            }).execute()

            st.session_state.chat_history.append({
                "role": "user",
                "content": user_prompt
            })

            # Fetch business profile
            profile_result = (
                client.table("business_profiles")
                .select("*")
                .eq("organization_id", org_id)
                .limit(1)
                .execute()
            )

            business_context = (
                profile_result.data[0]
                if profile_result.data else {}
            )

            # Fetch active services
            services_result = (
                client.table("services")
                .select("service_name, description, price")
                .eq("organization_id", org_id)
                .eq("is_active", True)
                .execute()
            )

            services_context = services_result.data or []

            # Fetch knowledge base
            knowledge_result = (
                client.table("knowledge_base")
                .select("question, answer")
                .eq("organization_id", org_id)
                .execute()
            )

            knowledge_context = knowledge_result.data or []

            # Build AI prompt
            system_prompt = f"""
You are a helpful AI business assistant.

BUSINESS PROFILE:
{business_context}

BUSINESS SERVICES:
{services_context}

KNOWLEDGE BASE:
{knowledge_context}

COMMUNICATION TONE:
{tone}

RESPONSE LANGUAGE:
{language}

CUSTOM INSTRUCTIONS:
{instructions}

RULES:
1. Answer according to the business information provided.
2. Do not invent services, prices, phone numbers or email addresses.
3. If information is unavailable, politely say so.
4. Follow the selected language and communication tone.
5. Give clear and helpful answers.
"""

            full_prompt = f"""
{system_prompt}

CUSTOMER MESSAGE:
{user_prompt}
"""

            # Generate Gemini response
            with st.chat_message("assistant"):

                with st.spinner("AI is thinking..."):

                    answer = generate_response(full_prompt)

                st.markdown(answer)

            st.session_state.chat_history.append({
                "role": "assistant",
                "content": answer
            })

            # Save assistant message
            client.table("messages").insert({
                "organization_id": org_id,
                "conversation_id": st.session_state.conversation_id,
                "sender_type": "assistant",
                "message_content": answer
            }).execute()

        except Exception as e:
            st.error(f"AI Assistant Error: {e}")

# Knowledge Base

elif menu == "Knowledge Base":

    st.title("📚 Knowledge Base")
    st.write("Manage business information and FAQs.")

    st.subheader("Add Frequently Asked Questions")

    with st.form("faq_form"):

        question = st.text_input(
            "Customer Question",
            placeholder="Example: What services do you offer?"
        )

        answer = st.text_area(
            "Business Answer",
            placeholder="Enter the correct answer for your business."
        )

        submitted = st.form_submit_button("Add FAQ")

        
        if submitted:

            if question.strip() and answer.strip():

                try:
                    client = st.session_state.supabase_client
                    org_id = st.session_state.organization_id

                    data = {
                        "organization_id": org_id,
                        "question": question.strip(),
                        "answer": answer.strip()
                    }

                    client.table("knowledge_base").insert(
                        data
                    ).execute()

                    st.success("FAQ saved successfully!")

                    st.write("**Question:**", question)
                    st.write("**Answer:**", answer)

                except Exception as e:
                    st.error(f"Database error: {e}")

            else:
                st.error("Please enter both question and answer.")





# Lead Management
elif menu == "Lead Management":

    st.title("👥 Lead Management")
    st.write("Collect and manage customer enquiries.")

    st.subheader("Add New Lead")

    with st.form("lead_form"):

        customer_name = st.text_input("Customer Name")
        customer_email = st.text_input("Customer Email")
        customer_phone = st.text_input("Customer Phone")
        service = st.text_input("Interested Service")
        message = st.text_area("Customer Message")

        submitted = st.form_submit_button("Add Lead")

    if submitted:

        if customer_name.strip() and (
            customer_email.strip() or customer_phone.strip()
        ):

            try:
                client = st.session_state.supabase_client
                org_id = st.session_state.organization_id

                data = {
                    "organization_id": org_id,
                    "customer_name": customer_name.strip(),
                    "customer_email": customer_email.strip(),
                    "customer_phone": customer_phone.strip(),
                    "service_name": service.strip(),
                    "message": message.strip(),
                    "status": "new"
                }

                
                lead_result = client.table("leads").insert(data).execute()

                st.success("Customer enquiry saved successfully!")

                # Execute Active Automation Rules
                try:
                    rules_result = (
                        client.table("automation_rules")
                        .select("*")
                        .eq("organization_id", org_id)
                        .eq("trigger_event", "New Lead Received")
                        .eq("is_active", True)
                        .execute()
                    )

                    for rule in rules_result.data:

                        if rule["action_type"] == "Display Success Notification":

                            st.success(
                                f"Automation Executed: {rule['rule_name']}"
                            )

                        elif rule["action_type"] == "Mark Lead as New":

                            if lead_result.data:
                                new_lead_id = lead_result.data[0]["id"]

                                client.table("leads").update({
                                    "status": "new"
                                }).eq(
                                    "id", new_lead_id
                                ).eq(
                                    "organization_id", org_id
                                ).execute()

                                st.success(
                                    f"Automation Executed: {rule['rule_name']}"
                                )

                        elif rule["action_type"] == "Send Email Notification":

                            st.warning(
                                "Email automation requires email service configuration."
                            )

                except Exception as automation_error:
                    st.error(
                        f"Automation execution error: {automation_error}"
                    )

                st.success("Customer enquiry saved successfully!")

            except Exception as e:
                st.error(f"Database error: {e}")

        else:
            st.error(
                "Enter the customer name and at least an email or phone number."
            )

    st.divider()
    st.subheader("📋 All Saved Leads")
    search_name = st.text_input(
    "🔍 Search Lead by Customer Name"
    )

    filter_status = st.selectbox(
        "Filter by Status",
        ["All", "new", "contacted", "converted", "lost"]
    )

    client = st.session_state.supabase_client
    org_id = st.session_state.organization_id

    # Update Lead Status
    st.subheader("🔄 Update Lead Status")

    try:
        leads_result = (
            client.table("leads")
            .select("id, customer_name, status")
            .eq("organization_id", org_id)
            .order("created_at", desc=True)
            .execute()
        )

        if leads_result.data:

            lead_options = {
                f"{lead['customer_name']} - {lead['status']}": lead["id"]
                for lead in leads_result.data
            }

            selected_lead = st.selectbox(
                "Select Lead",
                list(lead_options.keys())
            )

            new_status = st.selectbox(
                "New Status",
                ["new", "contacted", "converted", "lost"]
            )

            if st.button("Update Status"):
                client.table("leads").update({
                    "status": new_status
                }).eq(
                    "id", lead_options[selected_lead]
                ).eq(
                    "organization_id", org_id
                ).execute()

                st.success("Lead status updated successfully!")
                st.rerun()

        else:
            st.info("No leads available to update.")

    except Exception as e:
        st.error(f"Status update error: {e}")

        # Display All Leads
    try:
        result = (
            client.table("leads")
            .select("*")
            .eq("organization_id", org_id)
            .order("created_at", desc=True)
            .execute()
        )

        if result.data:

            filtered_leads = result.data

            if search_name:
                filtered_leads = [
                    lead for lead in filtered_leads
                    if search_name.lower() in lead["customer_name"].lower()
                ]

            if filter_status != "All":
                filtered_leads = [
                    lead for lead in filtered_leads
                    if lead["status"] == filter_status
                ]

            if filtered_leads:
                st.dataframe(filtered_leads, use_container_width=True)
                st.divider()
                st.subheader("🔍 Lead Details View")

                lead_options = {
                    f"{lead['customer_name']} - {lead['service_name']}": lead
                    for lead in filtered_leads
                }

                selected_lead_name = st.selectbox(
                    "Select a Lead",
                    list(lead_options.keys())
                )

                selected_lead = lead_options[selected_lead_name]

                with st.expander("View Complete Lead Details", expanded=True):

                    st.write("**Customer Name:**", selected_lead["customer_name"])
                    st.write("**Email:**", selected_lead["customer_email"])
                    st.write("**Phone:**", selected_lead["customer_phone"])
                    st.write("**Interested Service:**", selected_lead["service_name"])
                    st.write("**Message:**", selected_lead["message"])
                    st.write("**Status:**", selected_lead["status"])
                    st.write("**Created At:**", selected_lead["created_at"])
            else:
                st.info("No matching leads found.")

        else:
            st.info("No leads found yet.")

    except Exception as e:
        st.error(f"Could not load leads: {e}")
        



# Automation
elif menu == "Automation":

    st.title("⚙️ Automation")
    st.write("Configure business automation workflows.")

    st.subheader("Create Automation Rule")

    with st.form("automation_form"):

        rule_name = st.text_input(
            "Automation Rule Name",
            placeholder="Example: New Lead Notification"
        )

        trigger = st.selectbox(
            "Choose Trigger",
            [
                "New Lead Received",
                "New Conversation Started",
                "Customer Message Received"
            ]
        )

        action = st.selectbox(
            "Choose Action",
            [
                "Display Success Notification",
                "Mark Lead as New",
                "Send Email Notification"
            ]
        )

        enabled = st.checkbox("Enable Automation Rule")

        submitted = st.form_submit_button("Save Automation Rule")

        
        if submitted:

            if rule_name.strip():

                try:
                    client = st.session_state.supabase_client
                    org_id = st.session_state.organization_id

                    data = {
                        "organization_id": org_id,
                        "rule_name": rule_name.strip(),
                        "trigger_event": trigger,
                        "action_type": action,
                        "action_config": {},
                        "is_active": enabled
                    }

                    client.table("automation_rules").insert(
                        data
                    ).execute()

                    st.success("Automation rule saved successfully!")

                    st.write("**Rule Name:**", rule_name)
                    st.write("**Trigger:**", trigger)
                    st.write("**Action:**", action)
                    st.write(
                        "**Status:**",
                        "Enabled" if enabled else "Disabled"
                    )

                except Exception as e:
                    st.error(f"Database error: {e}")

            else:
                st.error("Please enter an automation rule name.")


# Settings

elif menu == "Settings":

    st.title("🔧 Settings")
    st.write("Manage BizPilot AI platform settings.")

    st.subheader("Platform Information")

    platform_name = st.text_input(
        "Platform Name",
        value="BizPilot AI"
    )

    admin_email = st.text_input(
        "Administrator Email",
        placeholder="admin@example.com"
    )

    default_language = st.selectbox(
        "Default Language",
        ["English", "Hindi", "Marathi"]
    )

    st.divider()

    st.subheader("Application Preferences")

    notifications = st.checkbox(
        "Enable Notifications",
        value=True
    )

    submitted = st.button("Save Settings")

    if submitted:

        st.success("Settings updated successfully!")

        st.write("Platform Name:", platform_name)
        st.write("Administrator Email:", admin_email)
        st.write("Default Language:", default_language)
        st.write(
            "Notifications:",
            "Enabled" if notifications else "Disabled"
        )