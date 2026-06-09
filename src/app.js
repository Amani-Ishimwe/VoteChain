let contractABI;
let web3;
let votingContract;
let currentAccount;

// Toast Notification Helper
function showToast(title, message, type = 'info') {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;

  let icon = 'fa-info-circle';
  if (type === 'success') icon = 'fa-check-circle';
  if (type === 'error') icon = 'fa-exclamation-circle';

  toast.innerHTML = `
    <i class="fa-solid ${icon} toast-icon"></i>
    <div class="toast-content">
      <div class="toast-title">${title}</div>
      <div class="toast-message">${message}</div>
    </div>
    <button class="toast-close" onclick="this.parentElement.remove()">
      <i class="fa-solid fa-xmark"></i>
    </button>
  `;

  container.appendChild(toast);

  // Auto remove after 5 seconds
  setTimeout(() => {
    toast.style.animation = 'fadeOut 0.5s forwards';
    toast.addEventListener('animationend', () => {
      toast.remove();
    });
  }, 5000);
}

// Load the Truffle Artifact / ABI
async function loadABI() {
  try {
    const response = await fetch('/build/contracts/Voting.json');
    contractABI = await response.json();
  } catch (err) {
    console.error("Failed to load ABI:", err);
    showToast("Error", "Could not load contract ABI. Make sure the project is compiled.", "error");
  }
}

// Connect MetaMask Wallet
async function connectMetaMask() {
  if (typeof window.ethereum !== 'undefined') {
    try {
      // Request account access
      const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
      web3 = new Web3(window.ethereum);
      currentAccount = accounts[0];

      // Update UI elements
      const accountEl = document.getElementById('account');
      accountEl.innerText = `${currentAccount.substring(0, 6)}...${currentAccount.substring(currentAccount.length - 4)}`;
      accountEl.title = currentAccount;

      const statusIndicator = document.getElementById('statusIndicator');
      statusIndicator.className = 'status-indicator connected';

      const connectButton = document.getElementById('connectButton');
      connectButton.innerHTML = '<i class="fa-solid fa-sync"></i> Reconnect';
      connectButton.className = 'btn btn-secondary';

      if (!contractABI) {
        await loadABI();
      }

      // Detect current network ID to get the deployed contract address
      const networkId = await web3.eth.net.getId();
      const deployedNetwork = contractABI.networks[networkId];

      if (!deployedNetwork) {
        showToast("Network Error", `The smart contract is not deployed on the current network (ID: ${networkId}). Available: ${Object.keys(contractABI.networks).join(', ')}`, "error");
        return;
      }

      votingContract = new web3.eth.Contract(contractABI.abi, deployedNetwork.address);
      showToast("Connected", "Wallet connected successfully!", "success");

      // Load candidates list from contract
      await loadCandidates();

      // Listen for account changes
      window.ethereum.on('accountsChanged', (newAccounts) => {
        if (newAccounts.length === 0) {
          handleDisconnect();
        } else {
          currentAccount = newAccounts[0];
          accountEl.innerText = `${currentAccount.substring(0, 6)}...${currentAccount.substring(currentAccount.length - 4)}`;
          accountEl.title = currentAccount;
          loadCandidates();
        }
      });

      // Listen for network changes
      window.ethereum.on('chainChanged', () => {
        window.location.reload();
      });

    } catch (err) {
      console.error("Failed to connect MetaMask:", err);
      showToast("Connection Failed", err.message || "An error occurred connecting to MetaMask", "error");
    }
  } else {
    showToast("MetaMask Missing", "Please install MetaMask to use this application.", "error");
  }
}

function handleDisconnect() {
  currentAccount = null;
  document.getElementById('account').innerText = "Not connected";
  document.getElementById('statusIndicator').className = 'status-indicator disconnected';
  document.getElementById('connectButton').innerHTML = '<i class="fa-solid fa-wallet"></i> Connect Wallet';
  document.getElementById('connectButton').className = 'btn btn-primary';
  document.getElementById('candidates').innerHTML = `
    <div class="loading-state">
      <i class="fa-solid fa-spinner fa-spin"></i>
      <p>Please connect your MetaMask wallet to load candidates.</p>
    </div>
  `;
  document.getElementById('totalCandidatesBadge').innerText = '0 Candidates';
}

// Load and render candidates from the contract
async function loadCandidates() {
  if (!votingContract || !currentAccount) return;

  try {
    const count = await votingContract.methods.candidatesCount().call();
    document.getElementById('totalCandidatesBadge').innerText = `${count} Candidates`;

    const list = document.getElementById("candidates");
    list.innerHTML = "";

    // Fetch all candidates and total votes first to calculate percentages
    const candidates = [];
    let totalVotes = 0;

    for (let i = 1; i <= count; i++) {
      const candidate = await votingContract.methods.candidates(i).call();
      candidates.push(candidate);
      totalVotes += parseInt(candidate.voteCount);
    }

    // Check if current user has voted
    const hasVoted = await votingContract.methods.voters(currentAccount).call();

    if (candidates.length === 0) {
      list.innerHTML = `
        <div class="loading-state">
          <i class="fa-solid fa-users-slash"></i>
          <p>No candidates registered yet.</p>
        </div>
      `;
      return;
    }

    // Render each candidate card
    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[i];
      const percentage = totalVotes > 0 ? ((parseInt(candidate.voteCount) / totalVotes) * 100).toFixed(0) : 0;

      const li = document.createElement("li");
      li.className = "candidate-item";

      const infoDiv = document.createElement("div");
      infoDiv.className = "candidate-info";

      infoDiv.innerHTML = `
        <div class="candidate-meta">
          <span class="candidate-name">${candidate.name}</span>
          <span class="candidate-votes"><span class="vote-count-num">${candidate.voteCount}</span> votes (${percentage}%)</span>
        </div>
        <div class="progress-container">
          <div class="progress-bar" style="width: ${percentage}%"></div>
        </div>
      `;

      const button = document.createElement("button");
      button.className = "btn btn-vote";
      button.innerText = hasVoted ? "Voted" : "Vote";
      if (hasVoted) {
        button.disabled = true;
      }
      button.onclick = () => castVote(candidate.id);

      li.appendChild(infoDiv);
      li.appendChild(button);
      list.appendChild(li);
    }
  } catch (err) {
    console.error("Error loading candidates:", err);
    showToast("Error", "Error loading candidates from contract.", "error");
  }
}

// Cast a vote for a candidate
async function castVote(candidateId) {
  if (!votingContract || !currentAccount) {
    showToast("Not Connected", "Please connect your wallet first.", "warning");
    return;
  }

  showToast("Transaction Pending", "Confirm the transaction in MetaMask.", "info");

  try {
    await votingContract.methods.vote(candidateId).send({ from: currentAccount });
    showToast("Vote Successful", "Your vote has been cast!", "success");
    await loadCandidates();
  } catch (err) {
    console.error("Error casting vote:", err);
    showToast("Transaction Failed", "Your vote was not cast. Did you already vote or reject the transaction?", "error");
  }
}

// Add a new candidate
async function addCandidate() {
  if (!votingContract || !currentAccount) {
    showToast("Not Connected", "Please connect your wallet first.", "warning");
    return;
  }

  const nameInput = document.getElementById("candidateInput");
  const name = nameInput.value.trim();

  if (!name) {
    showToast("Input Required", "Please enter a candidate name.", "warning");
    return;
  }

  showToast("Transaction Pending", "Confirm the transaction in MetaMask to add candidate.", "info");

  try {
    await votingContract.methods.addCandidate(name).send({ from: currentAccount });
    showToast("Success", `Candidate "${name}" registered successfully.`, "success");
    nameInput.value = ""; // Clear input
    await loadCandidates();
  } catch (err) {
    console.error("Error adding candidate:", err);
    showToast("Transaction Failed", "Failed to add candidate. Check console for details.", "error");
  }
}

// Initial check for wallet
window.addEventListener('load', async () => {
  await loadABI();
  if (window.ethereum && window.ethereum.selectedAddress) {
    // Auto-connect if already authorized
    connectMetaMask();
  }
});
