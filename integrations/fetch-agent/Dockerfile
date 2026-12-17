FROM python:3.14-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd --create-home agent
WORKDIR /home/agent
COPY agent.py backend_client.py serve.py fetch_users_ping.py LICENSE.shipmas ./
USER agent
EXPOSE 8000
CMD ["python", "-B", "-u", "serve.py"]
